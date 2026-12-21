import type { DocId, LibraryDocument, LibraryLayout, LibrarySort, Shelf } from './types';

/**
 * How a reader has arranged the library: shelves, the order of books on them, and how books are
 * sorted. A layout may name books this device doesn't have (their PDF is on another one), so every
 * edit keeps the ids it can't show.
 */

export const SHELF_NAME_MAX = 48;
export const BOOK_TITLE_MAX = 200;

export const EMPTY_LAYOUT: LibraryLayout = { shelves: [], unshelved: [], updatedAt: 0 };

/** One group of books as shown: a shelf, or (with a null id) the books not on any shelf. */
export interface LibrarySection {
  shelfId: string | null;
  name: string;
  books: LibraryDocument[];
}

const byTitle = (a: LibraryDocument, b: LibraryDocument) =>
  a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }) ||
  a.id.localeCompare(b.id);

const byRecent = (a: LibraryDocument, b: LibraryDocument) =>
  b.lastOpenedAt - a.lastOpenedAt || b.addedAt - a.addedAt;

/** Books in the reader's order. Ones it doesn't mention yet (newly added) come first. */
function inOwnOrder(books: LibraryDocument[], order: readonly DocId[]): LibraryDocument[] {
  const position = new Map(order.map((id, index) => [id, index]));
  return [...books].sort((a, b) => {
    const [i, j] = [position.get(a.id) ?? -1, position.get(b.id) ?? -1];
    return i - j || b.addedAt - a.addedAt;
  });
}

/**
 * Groups and sorts `docs` as the library shows them: every shelf in order, then everything else.
 * Until the reader has an order of their own, "My order" is the recently opened one.
 */
export function arrangeLibrary(
  layout: LibraryLayout,
  docs: readonly LibraryDocument[],
  sort: LibrarySort,
): LibrarySection[] {
  const byId = new Map(docs.map((doc) => [doc.id, doc]));
  const placed = new Set<DocId>();
  const sorted = (books: LibraryDocument[], order: readonly DocId[]) => {
    if (sort === 'title') return [...books].sort(byTitle);
    return sort === 'custom' && layout.arranged ? inOwnOrder(books, order) : [...books].sort(byRecent);
  };
  const sections: LibrarySection[] = layout.shelves.map((shelf) => {
    const books: LibraryDocument[] = [];
    for (const id of shelf.books) {
      const doc = byId.get(id);
      if (!doc || placed.has(id)) continue;
      placed.add(id);
      books.push(doc);
    }
    return { shelfId: shelf.id, name: shelf.name, books: sorted(books, shelf.books) };
  });
  const rest = docs.filter((doc) => !placed.has(doc.id));
  sections.push({ shelfId: null, name: 'Not on a shelf', books: sorted(rest, layout.unshelved) });
  return sections;
}

/**
 * Writes down the order on screen, ready for a book to be placed in it, so nothing jumps. The
 * first time, that is every shelf's. After that only `shelfId`'s changes (null: the books on no
 * shelf), so placing one book in a sorted library doesn't replace the order made elsewhere.
 * Ids of books that aren't here keep their place after the ones that are.
 */
export function keepShownOrder(
  layout: LibraryLayout,
  docs: readonly LibraryDocument[],
  sort: LibrarySort,
  shelfId: string | null,
): LibraryLayout {
  const sections = arrangeLibrary(layout, docs, sort);
  const here = new Set(docs.map((doc) => doc.id));
  const merged = (id: string | null, stored: DocId[]) => {
    if (layout.arranged && id !== shelfId) return stored;
    const shown = sections.find((section) => section.shelfId === id)?.books ?? [];
    return [...shown.map((book) => book.id), ...stored.filter((book) => !here.has(book))];
  };
  return {
    ...layout,
    arranged: true,
    shelves: layout.shelves.map((shelf) => ({ ...shelf, books: merged(shelf.id, shelf.books) })),
    unshelved: merged(null, layout.unshelved),
  };
}

export function shelfOf(layout: LibraryLayout, id: DocId): string | null {
  return layout.shelves.find((shelf) => shelf.books.includes(id))?.id ?? null;
}

/** Puts a book on `shelfId` (null: no shelf), before `beforeId` or else at the end. */
export function moveBook(
  layout: LibraryLayout,
  id: DocId,
  shelfId: string | null,
  beforeId: DocId | null = null,
): LibraryLayout {
  if (beforeId === id || (shelfId !== null && !layout.shelves.some((s) => s.id === shelfId))) return layout;
  const without = (ids: DocId[]) => ids.filter((other) => other !== id);
  const insert = (ids: DocId[]) => {
    const next = without(ids);
    const at = beforeId === null ? -1 : next.indexOf(beforeId);
    next.splice(at < 0 ? next.length : at, 0, id);
    return next;
  };
  return {
    ...layout,
    shelves: layout.shelves.map((shelf) => ({
      ...shelf,
      books: shelf.id === shelfId ? insert(shelf.books) : without(shelf.books),
    })),
    unshelved: shelfId === null ? insert(layout.unshelved) : without(layout.unshelved),
  };
}

const cleanName = (name: string) => name.trim().slice(0, SHELF_NAME_MAX);

export function addShelf(layout: LibraryLayout, id: string, name: string): LibraryLayout {
  const clean = cleanName(name);
  if (!clean) return layout;
  return { ...layout, shelves: [...layout.shelves, { id, name: clean, books: [] }] };
}

export function renameShelf(layout: LibraryLayout, id: string, name: string): LibraryLayout {
  const clean = cleanName(name);
  if (!clean) return layout;
  return { ...layout, shelves: layout.shelves.map((s) => (s.id === id ? { ...s, name: clean } : s)) };
}

/** Takes a shelf away. Its books stay in the library, no longer on a shelf. */
export function removeShelf(layout: LibraryLayout, id: string): LibraryLayout {
  const shelf = layout.shelves.find((s) => s.id === id);
  if (!shelf) return layout;
  return {
    ...layout,
    shelves: layout.shelves.filter((s) => s.id !== id),
    unshelved: [...layout.unshelved.filter((book) => !shelf.books.includes(book)), ...shelf.books],
  };
}

/** Moves a shelf one place up (-1) or down (1). */
export function moveShelf(layout: LibraryLayout, id: string, by: -1 | 1): LibraryLayout {
  const from = layout.shelves.findIndex((s) => s.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= layout.shelves.length) return layout;
  const shelves = [...layout.shelves];
  [shelves[from], shelves[to]] = [shelves[to], shelves[from]];
  return { ...layout, shelves };
}

/** Moves a shelf to just before `beforeId`, or to the end. */
export function moveShelfTo(layout: LibraryLayout, id: string, beforeId: string | null): LibraryLayout {
  const shelf = layout.shelves.find((s) => s.id === id);
  if (!shelf || beforeId === id) return layout;
  const shelves = layout.shelves.filter((s) => s.id !== id);
  const at = beforeId === null ? -1 : shelves.findIndex((s) => s.id === beforeId);
  shelves.splice(at < 0 ? shelves.length : at, 0, shelf);
  return shelves.every((s, i) => s === layout.shelves[i]) ? layout : { ...layout, shelves };
}

/** The book as the library shows it: under the reader's name for it, if they gave one. */
export function withTitle(doc: LibraryDocument, layout: LibraryLayout | undefined): LibraryDocument {
  const title = layout?.titles?.[doc.id];
  return title ? { ...doc, title } : doc;
}

/** Names a book. A blank name, or the book's own title, goes back to that title. */
export function renameBook(
  layout: LibraryLayout,
  id: DocId,
  name: string,
  originalTitle: string,
): LibraryLayout {
  const clean = name.trim().slice(0, BOOK_TITLE_MAX);
  const { [id]: previous, ...others } = layout.titles ?? {};
  const next = clean && clean !== originalTitle ? clean : undefined;
  if (next === previous) return layout;
  return { ...layout, titles: next ? { ...others, [id]: next } : others };
}

// ------------------------------------------------------------ sync and backups

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const bookIds = (v: unknown): DocId[] =>
  Array.isArray(v) ? [...new Set(v.filter((id): id is string => typeof id === 'string' && id !== ''))] : [];

/** Defensive parse of a layout from another device or a backup. */
export function parseLibraryLayout(value: unknown): LibraryLayout | undefined {
  if (!isObject(value) || typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt))
    return undefined;
  const shelves: Shelf[] = [];
  for (const entry of Array.isArray(value.shelves) ? value.shelves : []) {
    if (!isObject(entry) || typeof entry.id !== 'string' || typeof entry.name !== 'string') continue;
    const name = cleanName(entry.name);
    if (!entry.id || !name || shelves.some((s) => s.id === entry.id)) continue;
    shelves.push({ id: entry.id, name, books: bookIds(entry.books) });
  }
  const titles: Record<DocId, string> = {};
  for (const [id, title] of Object.entries(isObject(value.titles) ? value.titles : {})) {
    const clean = typeof title === 'string' ? title.trim().slice(0, BOOK_TITLE_MAX) : '';
    if (id && clean) titles[id] = clean;
  }
  return {
    shelves,
    ...(Object.keys(titles).length > 0 && { titles }),
    unshelved: bookIds(value.unshelved),
    ...(value.arranged === true && { arranged: true }),
    updatedAt: value.updatedAt,
  };
}

/** Equal layouts give equal strings, whatever order their properties were written in. */
export function layoutFingerprint(layout: LibraryLayout): string {
  return JSON.stringify([
    layout.updatedAt,
    layout.arranged === true,
    layout.shelves.map((shelf) => [shelf.id, shelf.name, shelf.books]),
    layout.unshelved,
    Object.entries(layout.titles ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)),
  ]);
}

/** The more recently edited of two layouts, with a deterministic tie-break so devices agree. */
export function newerLayout(a: LibraryLayout | undefined, b: LibraryLayout): LibraryLayout {
  if (!a) return b;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  return layoutFingerprint(a) >= layoutFingerprint(b) ? a : b;
}
