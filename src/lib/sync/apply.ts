import { type BookData, mergeSharedColorKey, updateBookData } from '../storage/repository';
import type { ColorKey, DocId } from '../types';
import { mergeBookData, sameBookData } from './merge';

type MergedListener = (docId: DocId, data: BookData) => void;
const listeners = new Set<MergedListener>();

/**
 * Notifies `listener` when data from another device or a backup changed a
 * book's annotations or progress, so open views can refresh. Returns an
 * unsubscribe function.
 */
export function onBookDataMerged(listener: MergedListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

type SharedKeyListener = (key: ColorKey) => void;
const sharedKeyListeners = new Set<SharedKeyListener>();

/** Like `onBookDataMerged`, for the colour key shared by all books. */
export function onSharedColorKeyMerged(listener: SharedKeyListener): () => void {
  sharedKeyListeners.add(listener);
  return () => sharedKeyListeners.delete(listener);
}

/** Takes `incoming` as the shared colour key if it is newer. Returns true if it was. */
export async function mergeSharedKeyIntoLibrary(incoming: ColorKey): Promise<boolean> {
  const winner = await mergeSharedColorKey(incoming);
  if (winner) for (const listener of sharedKeyListeners) listener(winner);
  return winner !== null;
}

/**
 * Merges `incoming` copies of a book's data into the library. Returns true if
 * anything on this device changed.
 */
export async function mergeIntoLibrary(docId: DocId, incoming: readonly BookData[]): Promise<boolean> {
  let changed = false;
  const result = await updateBookData(docId, (current) => {
    const merged = mergeBookData([current, ...incoming]);
    changed = !sameBookData(current, merged);
    return changed ? merged : null;
  });
  if (changed && result) for (const listener of listeners) listener(docId, result);
  return changed;
}
