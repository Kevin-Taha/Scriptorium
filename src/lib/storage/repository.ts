import {
  DEFAULT_SETTINGS,
  type AnnotationKind,
  type AppSettings,
  type Bookmark,
  type ColorKey,
  type DocId,
  type Highlight,
  type LibraryDocument,
  type LibraryLayout,
  type MarginNote,
  type ReadingState,
  type Tombstone,
} from '../types';
import { fingerprint, newerColorKey } from '../colorKey';
import { EMPTY_LAYOUT, layoutFingerprint, newerLayout } from '../libraryLayout';
import { nextStamp } from '../sync/clock';
import { type FolderFileRecord, getDB } from './db';

/**
 * Typed persistence API. Every feature goes through these functions rather than
 * touching IndexedDB directly, so the backing store can be swapped later
 * (e.g. a filesystem store in a desktop build).
 */

// ------------------------------------------------------------ change events

export interface LibraryChange {
  docId: DocId;
}

type ChangeListener = (change: LibraryChange) => void;
const changeListeners = new Set<ChangeListener>();

/**
 * Notifies `listener` after any annotation or reading-progress write for a
 * book. Sync uses this to know which books to upload. Returns an unsubscribe.
 */
export function onLibraryChange(listener: ChangeListener): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

function emitChange(docId: DocId): void {
  for (const listener of changeListeners) listener({ docId });
}

// ---------------------------------------------------------------- documents

export async function listDocuments(): Promise<LibraryDocument[]> {
  const db = await getDB();
  const docs = await db.getAll('documents');
  return docs.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

export async function getDocument(id: DocId): Promise<LibraryDocument | undefined> {
  return (await getDB()).get('documents', id);
}

export async function putDocument(doc: LibraryDocument, file?: Blob): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['documents', 'files'], 'readwrite');
  await tx.objectStore('documents').put(doc);
  if (file) await tx.objectStore('files').put(file, doc.id);
  await tx.done;
}

export async function updateDocument(id: DocId, patch: Partial<Omit<LibraryDocument, 'id'>>): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('documents', 'readwrite');
  const existing = await tx.store.get(id);
  if (existing) await tx.store.put({ ...existing, ...patch });
  await tx.done;
}

/** The book's bytes when they are stored in the browser (imported books). */
export async function getDocumentFile(id: DocId): Promise<Blob | undefined> {
  return (await getDB()).get('files', id);
}

/** Drops a book's browser copy, keeping its library entry (e.g. once it lives in the folder). */
export async function deleteDocumentFile(id: DocId): Promise<void> {
  await (await getDB()).delete('files', id);
}

/**
 * Removes a book from the library list only, keeping its annotations and
 * progress (e.g. a folder book after its folder is unlinked; linking the
 * folder again brings everything back).
 */
export async function removeDocumentEntry(id: DocId): Promise<void> {
  await (await getDB()).delete('documents', id);
}

/**
 * Removes a book and everything attached to it on this device (file,
 * progress, bookmarks, notes, highlights). Deliberately records no
 * tombstones: removing a book here does not erase its notes on other devices.
 */
export async function deleteDocument(id: DocId): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(
    ['documents', 'files', 'readingState', 'bookmarks', 'notes', 'highlights', 'tombstones', 'meta'],
    'readwrite',
  );
  await Promise.all([
    tx.objectStore('meta').delete(colorKeyName(id)),
    tx.objectStore('documents').delete(id),
    tx.objectStore('files').delete(id),
    tx.objectStore('readingState').delete(id),
  ]);
  for (const storeName of ['bookmarks', 'notes', 'highlights', 'tombstones'] as const) {
    const store = tx.objectStore(storeName);
    for (const key of await store.index('docId').getAllKeys(id)) await store.delete(key);
  }
  await tx.done;
}

// ------------------------------------------------------------ reading state

export async function getReadingState(docId: DocId): Promise<ReadingState | undefined> {
  return (await getDB()).get('readingState', docId);
}

export async function putReadingState(state: ReadingState): Promise<void> {
  await (await getDB()).put('readingState', state);
  emitChange(state.docId);
}

// ------------------------------------------------------ annotations (shared)

const STORE_FOR_KIND = { note: 'notes', highlight: 'highlights', bookmark: 'bookmarks' } as const;

type Annotation = Pick<MarginNote, 'id' | 'docId' | 'createdAt'> & { updatedAt?: number };

/** The deletion record for `record`, stamped after the version being deleted even on a slow clock. */
function tombstoneFor(kind: AnnotationKind, record: Annotation): Tombstone {
  return {
    id: record.id,
    kind,
    docId: record.docId,
    deletedAt: nextStamp(record.updatedAt ?? record.createdAt),
  };
}

async function deleteAnnotation(kind: AnnotationKind, id: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction([STORE_FOR_KIND[kind], 'tombstones'], 'readwrite');
  const store = tx.objectStore(STORE_FOR_KIND[kind]);
  const existing = (await store.get(id)) as Annotation | undefined;
  if (!existing) {
    await tx.done;
    return;
  }
  await Promise.all([
    store.delete(id),
    tx.objectStore('tombstones').put(tombstoneFor(kind, existing)),
    tx.done,
  ]);
  emitChange(existing.docId);
}

// ---------------------------------------------------------------- bookmarks

export async function listBookmarks(docId: DocId): Promise<Bookmark[]> {
  const items = await (await getDB()).getAllFromIndex('bookmarks', 'docId', docId);
  return items.sort((a, b) => a.page - b.page || a.createdAt - b.createdAt);
}

export async function putBookmark(bookmark: Bookmark): Promise<void> {
  const tx = (await getDB()).transaction(['bookmarks', 'tombstones'], 'readwrite');
  // A put revives a record deleted earlier (e.g. Undo), so its tombstone goes.
  await Promise.all([
    tx.objectStore('bookmarks').put(bookmark),
    tx.objectStore('tombstones').delete(bookmark.id),
    tx.done,
  ]);
  emitChange(bookmark.docId);
}

export function deleteBookmark(id: string): Promise<void> {
  return deleteAnnotation('bookmark', id);
}

// -------------------------------------------------------------------- notes

export async function listNotes(docId: DocId): Promise<MarginNote[]> {
  const items = await (await getDB()).getAllFromIndex('notes', 'docId', docId);
  return items.sort((a, b) => a.page - b.page || a.y - b.y || a.createdAt - b.createdAt);
}

export async function putNote(note: MarginNote): Promise<void> {
  const tx = (await getDB()).transaction(['notes', 'tombstones'], 'readwrite');
  await Promise.all([
    tx.objectStore('notes').put(note),
    tx.objectStore('tombstones').delete(note.id),
    tx.done,
  ]);
  emitChange(note.docId);
}

export function deleteNote(id: string): Promise<void> {
  return deleteAnnotation('note', id);
}

// --------------------------------------------------------------- highlights

/** Reading order: by page, then top to bottom, then oldest first. */
export async function listHighlights(docId: DocId): Promise<Highlight[]> {
  const items = await (await getDB()).getAllFromIndex('highlights', 'docId', docId);
  const top = (h: Highlight) => h.rects[0]?.y ?? 0;
  return items.sort((a, b) => a.page - b.page || top(a) - top(b) || a.createdAt - b.createdAt);
}

export async function putHighlight(highlight: Highlight): Promise<void> {
  const tx = (await getDB()).transaction(['highlights', 'tombstones'], 'readwrite');
  await Promise.all([
    tx.objectStore('highlights').put(highlight),
    tx.objectStore('tombstones').delete(highlight.id),
    tx.done,
  ]);
  emitChange(highlight.docId);
}

export function deleteHighlight(id: string): Promise<void> {
  return deleteAnnotation('highlight', id);
}

// --------------------------------------------------------------- color key

const SHARED_COLOR_KEY = 'colorKey';
const colorKeyName = (docId: DocId | null) => (docId ? `${SHARED_COLOR_KEY}:${docId}` : SHARED_COLOR_KEY);

const sharedKeyListeners = new Set<() => void>();

/** Notifies `listener` after the reader edits the shared color key. Returns an unsubscribe. */
export function onSharedColorKeyChange(listener: () => void): () => void {
  sharedKeyListeners.add(listener);
  return () => sharedKeyListeners.delete(listener);
}

/** A book's own color key, or the shared one when `docId` is null. */
export async function getColorKey(docId: DocId | null): Promise<ColorKey | undefined> {
  return getMeta<ColorKey>(colorKeyName(docId));
}

export async function putColorKey(docId: DocId | null, key: ColorKey): Promise<void> {
  await putMeta(colorKeyName(docId), key);
  if (docId) emitChange(docId);
  else for (const listener of sharedKeyListeners) listener();
}

/** Keeps whichever shared key is newer. Returns the stored key if `incoming` replaced it. */
export async function mergeSharedColorKey(incoming: ColorKey): Promise<ColorKey | null> {
  const tx = (await getDB()).transaction('meta', 'readwrite');
  const current = (await tx.store.get(SHARED_COLOR_KEY)) as ColorKey | undefined;
  const winner = newerColorKey(current, incoming)!;
  const changed = !current || fingerprint(winner) !== fingerprint(current);
  if (changed) await tx.store.put(winner, SHARED_COLOR_KEY);
  await tx.done;
  return changed ? winner : null;
}

// ----------------------------------------------------------- library layout

const LIBRARY_LAYOUT = 'libraryLayout';

const layoutListeners = new Set<() => void>();

/** Notifies `listener` after the reader rearranges the library. Returns an unsubscribe. */
export function onLibraryLayoutChange(listener: () => void): () => void {
  layoutListeners.add(listener);
  return () => layoutListeners.delete(listener);
}

export async function getLibraryLayout(): Promise<LibraryLayout | undefined> {
  return getMeta<LibraryLayout>(LIBRARY_LAYOUT);
}

/**
 * Applies the reader's edit to the stored layout in one transaction. `update` returns its argument
 * to change nothing. Returns the layout now stored.
 */
export async function updateLibraryLayout(
  update: (current: LibraryLayout) => LibraryLayout,
): Promise<LibraryLayout> {
  const tx = (await getDB()).transaction('meta', 'readwrite');
  const current = ((await tx.store.get(LIBRARY_LAYOUT)) as LibraryLayout | undefined) ?? EMPTY_LAYOUT;
  const edited = update(current);
  if (edited === current) {
    await tx.done;
    return current;
  }
  const next = { ...edited, updatedAt: nextStamp(current.updatedAt) };
  await tx.store.put(next, LIBRARY_LAYOUT);
  await tx.done;
  for (const listener of layoutListeners) listener();
  return next;
}

/** Keeps whichever layout is newer. Returns the stored one if `incoming` replaced it. */
export async function mergeLibraryLayout(incoming: LibraryLayout): Promise<LibraryLayout | null> {
  const tx = (await getDB()).transaction('meta', 'readwrite');
  const current = (await tx.store.get(LIBRARY_LAYOUT)) as LibraryLayout | undefined;
  const winner = newerLayout(current, incoming);
  const changed = !current || layoutFingerprint(winner) !== layoutFingerprint(current);
  if (changed) await tx.store.put(winner, LIBRARY_LAYOUT);
  await tx.done;
  return changed ? winner : null;
}

// ------------------------------------------------- whole-book data (sync)

/** Everything a reader has added to one book: the unit that sync and backups move around. */
export interface BookData {
  notes: MarginNote[];
  highlights: Highlight[];
  bookmarks: Bookmark[];
  tombstones: Tombstone[];
  progress?: ReadingState;
  /** The book's own color key, if it was ever given one. */
  colorKey?: ColorKey;
}

export async function getBookData(docId: DocId): Promise<BookData> {
  const db = await getDB();
  const tx = db.transaction(['notes', 'highlights', 'bookmarks', 'tombstones', 'readingState', 'meta']);
  const [notes, highlights, bookmarks, tombstones, progress, colorKey] = await Promise.all([
    tx.objectStore('notes').index('docId').getAll(docId),
    tx.objectStore('highlights').index('docId').getAll(docId),
    tx.objectStore('bookmarks').index('docId').getAll(docId),
    tx.objectStore('tombstones').index('docId').getAll(docId),
    tx.objectStore('readingState').get(docId),
    tx.objectStore('meta').get(colorKeyName(docId)) as Promise<ColorKey | undefined>,
  ]);
  await tx.done;
  return { notes, highlights, bookmarks, tombstones, progress, ...(colorKey && { colorKey }) };
}

/**
 * Atomically transforms a book's annotations, tombstones and progress: reads
 * them, passes them to `update`, and writes the result in the same
 * transaction, so a concurrent local edit can't be lost in between. `update`
 * must be synchronous; return null to leave the data untouched. Emits no change
 * event, since the new data came from elsewhere (another device or a backup).
 */
export async function updateBookData(
  docId: DocId,
  update: (current: BookData) => BookData | null,
): Promise<BookData | null> {
  const db = await getDB();
  const stores = ['notes', 'highlights', 'bookmarks', 'tombstones'] as const;
  const tx = db.transaction(
    ['notes', 'highlights', 'bookmarks', 'tombstones', 'readingState', 'meta'],
    'readwrite',
  );
  const [notes, highlights, bookmarks, tombstones, progress, colorKey] = await Promise.all([
    tx.objectStore('notes').index('docId').getAll(docId),
    tx.objectStore('highlights').index('docId').getAll(docId),
    tx.objectStore('bookmarks').index('docId').getAll(docId),
    tx.objectStore('tombstones').index('docId').getAll(docId),
    tx.objectStore('readingState').get(docId),
    tx.objectStore('meta').get(colorKeyName(docId)) as Promise<ColorKey | undefined>,
  ]);
  const next = update({ notes, highlights, bookmarks, tombstones, progress, ...(colorKey && { colorKey }) });
  if (!next) {
    await tx.done;
    return null;
  }
  const writes: Promise<unknown>[] = [];
  for (const name of stores) {
    const store = tx.objectStore(name);
    const keep = new Set(next[name].map((r) => r.id));
    for (const record of { notes, highlights, bookmarks, tombstones }[name]) {
      if (!keep.has(record.id)) writes.push(store.delete(record.id));
    }
  }
  for (const note of next.notes) writes.push(tx.objectStore('notes').put(note));
  for (const highlight of next.highlights) writes.push(tx.objectStore('highlights').put(highlight));
  for (const bookmark of next.bookmarks) writes.push(tx.objectStore('bookmarks').put(bookmark));
  for (const tombstone of next.tombstones) writes.push(tx.objectStore('tombstones').put(tombstone));
  if (next.progress) writes.push(tx.objectStore('readingState').put(next.progress));
  if (next.colorKey) writes.push(tx.objectStore('meta').put(next.colorKey, colorKeyName(docId)));
  await Promise.all([...writes, tx.done]);
  return next;
}

/**
 * Starts a book over: deletes its notes, highlights and bookmarks, returns the
 * reading position to the first page, clears the book's own color key and marks
 * the book as not opened yet. The book, its contents and the zoom level stay.
 *
 * Folder sync merges devices' data, so the reset has to outrank what other
 * devices still hold: every deletion leaves a tombstone, and the position is
 * replaced by a newer one (rather than removed, which would let an older
 * position from elsewhere win). Everything happens in one transaction, so a
 * failure changes nothing.
 */
export async function resetBookProgress(docId: DocId, deviceId?: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(
    ['documents', 'readingState', 'notes', 'highlights', 'bookmarks', 'tombstones', 'meta'],
    'readwrite',
  );
  const writes: Promise<unknown>[] = [];
  const tombstones = tx.objectStore('tombstones');
  for (const kind of ['note', 'highlight', 'bookmark'] as const) {
    const store = tx.objectStore(STORE_FOR_KIND[kind]);
    for (const record of (await store.index('docId').getAll(docId)) as Annotation[]) {
      writes.push(store.delete(record.id), tombstones.put(tombstoneFor(kind, record)));
    }
  }
  const progress = await tx.objectStore('readingState').get(docId);
  if (progress) {
    writes.push(
      tx.objectStore('readingState').put({
        docId,
        location: { page: 1, offset: 0 },
        zoom: progress.zoom,
        updatedAt: nextStamp(progress.updatedAt),
        deviceId,
      }),
    );
  }
  // A book's own color key goes too. An emptied, newer key (rather than none) stops another device's
  // older copy from bringing it back. The key shared by all books is not this book's to clear.
  const meta = tx.objectStore('meta');
  const key = (await meta.get(colorKeyName(docId))) as ColorKey | undefined;
  if (key) {
    const cleared: ColorKey = { meanings: {}, followsShared: true, updatedAt: nextStamp(key.updatedAt) };
    writes.push(meta.put(cleared, colorKeyName(docId)));
  }
  const doc = await tx.objectStore('documents').get(docId);
  if (doc) writes.push(tx.objectStore('documents').put({ ...doc, lastOpenedAt: 0 }));
  await Promise.all([...writes, tx.done]);
  emitChange(docId);
}

/** Ids of every book that has notes, highlights, bookmarks, deletions or progress on this device. */
export async function listDocIdsWithData(): Promise<DocId[]> {
  const db = await getDB();
  const ids = new Set<DocId>();
  for (const name of ['notes', 'highlights', 'bookmarks', 'tombstones'] as const) {
    for (const record of await db.getAll(name)) ids.add(record.docId);
  }
  for (const key of await db.getAllKeys('readingState')) ids.add(key);
  const prefix = `${SHARED_COLOR_KEY}:`;
  for (const key of await db.getAllKeys('meta'))
    if (key.startsWith(prefix)) ids.add(key.slice(prefix.length));
  return [...ids];
}

// --------------------------------------------------------------------- meta

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await (await getDB()).get('meta', key)) as T | undefined;
}

export async function putMeta(key: string, value: unknown): Promise<void> {
  await (await getDB()).put('meta', value, key);
}

export async function deleteMeta(key: string): Promise<void> {
  await (await getDB()).delete('meta', key);
}

// ------------------------------------------------------------- folder index

export async function listFolderFiles(): Promise<FolderFileRecord[]> {
  return (await getDB()).getAll('folderFiles');
}

export async function putFolderFile(record: FolderFileRecord): Promise<void> {
  await (await getDB()).put('folderFiles', record);
}

export async function deleteFolderFile(path: string): Promise<void> {
  await (await getDB()).delete('folderFiles', path);
}

export async function clearFolderFiles(): Promise<void> {
  await (await getDB()).clear('folderFiles');
}

// ----------------------------------------------------------------- settings

export async function getSettings(): Promise<AppSettings> {
  const stored = await (await getDB()).get('settings', 'app');
  return { ...DEFAULT_SETTINGS, ...stored };
}

export async function putSettings(settings: AppSettings): Promise<void> {
  await (await getDB()).put('settings', settings, 'app');
}
