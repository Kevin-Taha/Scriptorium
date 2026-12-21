import type { LibrarySort } from '@/lib/types';

/**
 * How this screen shows the library. Unlike shelves and book order these aren't synced: a phone and
 * a desktop want different things, and looking at a library shouldn't count as editing it.
 */

export type LibraryViewMode = 'covers' | 'list';

const SORT_KEY = 'scriptorium.librarySort';
const VIEW_KEY = 'scriptorium.libraryView';
const COLLAPSED_KEY = 'scriptorium.collapsedShelves';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Private browsing or full storage: the choice still holds for this visit.
  }
}

/** Null until the reader picks one. */
export function loadSort(): LibrarySort | null {
  const stored = read(SORT_KEY);
  return stored === 'recent' || stored === 'title' || stored === 'custom' ? stored : null;
}
export const saveSort = (sort: LibrarySort) => write(SORT_KEY, sort);

export const loadView = (): LibraryViewMode => (read(VIEW_KEY) === 'list' ? 'list' : 'covers');
export const saveView = (view: LibraryViewMode) => write(VIEW_KEY, view);

export function loadCollapsed(): Set<string> {
  try {
    const stored: unknown = JSON.parse(read(COLLAPSED_KEY) ?? '[]');
    return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}
export const saveCollapsed = (ids: Set<string>) => write(COLLAPSED_KEY, JSON.stringify([...ids]));
