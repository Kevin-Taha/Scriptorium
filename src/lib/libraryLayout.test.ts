import { describe, expect, it } from 'vitest';
import {
  addShelf,
  arrangeLibrary,
  EMPTY_LAYOUT,
  keepShownOrder,
  moveBook,
  moveShelf,
  newerLayout,
  parseLibraryLayout,
  removeShelf,
  sortLibrary,
} from './libraryLayout';
import type { LibraryDocument, LibraryLayout } from './types';

const doc = (id: string, lastOpenedAt: number, addedAt = 0): LibraryDocument => ({
  id,
  title: `Book ${id}`,
  fileName: `${id}.pdf`,
  fileSize: 1,
  pageCount: 1,
  addedAt,
  lastOpenedAt,
});

const docs = [doc('b', 30), doc('c', 20), doc('a', 10)];
const shown = (layout: LibraryLayout, books = docs) =>
  arrangeLibrary(layout, books).map((section) => section.books.map((book) => book.id));

describe('arranging the library', () => {
  it('sorts by recent, by title, or in the reader’s order', () => {
    expect(shown(EMPTY_LAYOUT)).toEqual([['b', 'c', 'a']]);
    expect(shown({ ...EMPTY_LAYOUT, sort: 'title' })).toEqual([['a', 'b', 'c']]);
    expect(shown({ ...EMPTY_LAYOUT, sort: 'custom', unshelved: ['c', 'a', 'b'] })).toEqual([['c', 'a', 'b']]);
  });

  it('shows newly added books first in the reader’s order', () => {
    const layout: LibraryLayout = { ...EMPTY_LAYOUT, sort: 'custom', unshelved: ['c', 'a'] };
    expect(shown(layout, [...docs, doc('new', 0, 5)])).toEqual([['new', 'b', 'c', 'a']]);
  });

  it('starts "My order" from what is on screen, then returns to the reader’s own', () => {
    const shelved = moveBook(addShelf(EMPTY_LAYOUT, 's', 'Physics'), 'a', 's');
    const custom = sortLibrary(shelved, 'custom', docs);
    expect(shown(custom)).toEqual([['a'], ['b', 'c']]);
    const reordered = moveBook(custom, 'c', null, 'b');
    const back = sortLibrary(sortLibrary(reordered, 'title', docs), 'custom', docs);
    expect(shown(back)).toEqual([['a'], ['c', 'b']]);
  });

  it('keeps books this device doesn’t have', () => {
    const layout: LibraryLayout = {
      ...EMPTY_LAYOUT,
      shelves: [{ id: 's', name: 'Physics', books: ['elsewhere', 'a'] }],
      unshelved: ['far-away'],
    };
    const next = moveBook(keepShownOrder(layout, docs), 'b', 's', 'a');
    expect(next.shelves[0].books).toEqual(['b', 'a', 'elsewhere']);
    expect(next.unshelved).toEqual(['c', 'far-away']);
  });

  it('keeps every book when a shelf is deleted', () => {
    const layout = moveBook(addShelf(EMPTY_LAYOUT, 's', ' Physics '), 'a', 's');
    expect(layout.shelves[0].name).toBe('Physics');
    const next = removeShelf(layout, 's');
    expect(next.shelves).toEqual([]);
    expect(shown(next)).toEqual([['b', 'c', 'a']]);
  });

  it('ignores moves to a shelf that no longer exists, and blank shelf names', () => {
    expect(moveBook(EMPTY_LAYOUT, 'a', 'gone')).toBe(EMPTY_LAYOUT);
    expect(addShelf(EMPTY_LAYOUT, 's', '  ')).toBe(EMPTY_LAYOUT);
  });

  it('reorders shelves', () => {
    const layout = addShelf(addShelf(EMPTY_LAYOUT, '1', 'One'), '2', 'Two');
    expect(moveShelf(layout, '2', -1).shelves.map((s) => s.id)).toEqual(['2', '1']);
    expect(moveShelf(layout, '1', -1)).toBe(layout);
  });
});

describe('layouts from elsewhere', () => {
  it('drops what it can’t trust', () => {
    expect(parseLibraryLayout({ shelves: [] })).toBeUndefined();
    expect(
      parseLibraryLayout({
        updatedAt: 1,
        sort: 'colour',
        unshelved: ['a', 'a', 7],
        shelves: [{ id: 's', name: 'Physics', books: null }, { name: 'No id' }],
      }),
    ).toEqual({
      updatedAt: 1,
      sort: 'recent',
      unshelved: ['a'],
      shelves: [{ id: 's', name: 'Physics', books: [] }],
    });
  });

  it('takes the newer one, and agrees on ties', () => {
    const older = { ...EMPTY_LAYOUT, updatedAt: 1 };
    const newer = { ...EMPTY_LAYOUT, updatedAt: 2 };
    expect(newerLayout(older, newer)).toBe(newer);
    expect(newerLayout(newer, older)).toBe(newer);
    const other: LibraryLayout = { ...newer, sort: 'title' };
    expect(newerLayout(newer, other)).toEqual(newerLayout(other, newer));
  });
});
