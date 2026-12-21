import { describe, expect, it } from 'vitest';
import {
  addShelf,
  arrangeLibrary,
  EMPTY_LAYOUT,
  keepShownOrder,
  moveBook,
  moveShelf,
  moveShelfTo,
  newerLayout,
  parseLibraryLayout,
  removeShelf,
  renameBook,
  withTitle,
} from './libraryLayout';
import type { LibraryDocument, LibraryLayout, LibrarySort } from './types';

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
const shown = (layout: LibraryLayout, sort: LibrarySort = 'custom', books = docs) =>
  arrangeLibrary(layout, books, sort).map((section) => section.books.map((book) => book.id));

describe('arranging the library', () => {
  it('sorts by recent, by title, or in the reader’s order', () => {
    const own: LibraryLayout = { ...EMPTY_LAYOUT, arranged: true, unshelved: ['c', 'a', 'b'] };
    expect(shown(own, 'recent')).toEqual([['b', 'c', 'a']]);
    expect(shown(own, 'title')).toEqual([['a', 'b', 'c']]);
    expect(shown(own)).toEqual([['c', 'a', 'b']]);
    // With no order of their own yet, "My order" is the recent one.
    expect(shown(EMPTY_LAYOUT)).toEqual([['b', 'c', 'a']]);
  });

  it('shows newly added books first in the reader’s order', () => {
    const layout: LibraryLayout = { ...EMPTY_LAYOUT, arranged: true, unshelved: ['c', 'a'] };
    expect(shown(layout, 'custom', [...docs, doc('new', 0, 5)])).toEqual([['new', 'b', 'c', 'a']]);
  });

  it('writes down only the shelf being changed once the reader has an order', () => {
    const layout: LibraryLayout = {
      ...EMPTY_LAYOUT,
      arranged: true,
      shelves: [{ id: 's', name: 'Physics', books: ['c', 'a'] }],
      unshelved: ['b'],
    };
    const next = keepShownOrder(layout, docs, 'title', null);
    expect(next.shelves[0].books).toEqual(['c', 'a']);
    expect(keepShownOrder(layout, docs, 'title', 's').shelves[0].books).toEqual(['a', 'c']);
  });

  it('keeps books this device doesn’t have', () => {
    const layout: LibraryLayout = {
      ...EMPTY_LAYOUT,
      shelves: [{ id: 's', name: 'Physics', books: ['elsewhere', 'a'] }],
      unshelved: ['far-away'],
    };
    const next = moveBook(keepShownOrder(layout, docs, 'recent', 's'), 'b', 's', 'a');
    expect(next.shelves[0].books).toEqual(['b', 'a', 'elsewhere']);
    expect(next.unshelved).toEqual(['c', 'far-away']);
  });

  it('keeps every book when a shelf is deleted', () => {
    const layout = moveBook(addShelf(EMPTY_LAYOUT, 's', ' Physics '), 'a', 's');
    expect(layout.shelves[0].name).toBe('Physics');
    const next = removeShelf(layout, 's');
    expect(next.shelves).toEqual([]);
    expect(shown(next, 'recent')).toEqual([['b', 'c', 'a']]);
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

describe('renaming books and moving shelves', () => {
  it('names a book, and goes back to its own title when cleared', () => {
    const named = renameBook(EMPTY_LAYOUT, 'a', '  Mechanics  ', 'Book a');
    expect(withTitle(docs[2], named).title).toBe('Mechanics');
    expect(parseLibraryLayout({ ...named, updatedAt: 1 })?.titles).toEqual({ a: 'Mechanics' });
    expect(withTitle(docs[2], renameBook(named, 'a', '', 'Book a')).title).toBe('Book a');
    expect(renameBook(EMPTY_LAYOUT, 'a', 'Book a', 'Book a')).toBe(EMPTY_LAYOUT);
  });

  it('puts a shelf before another, or last', () => {
    const layout = ['1', '2', '3'].reduce((l, id) => addShelf(l, id, id), EMPTY_LAYOUT);
    const order = (l: LibraryLayout) => l.shelves.map((s) => s.id);
    expect(order(moveShelfTo(layout, '3', '1'))).toEqual(['3', '1', '2']);
    expect(order(moveShelfTo(layout, '1', null))).toEqual(['2', '3', '1']);
    expect(moveShelfTo(layout, '1', '2')).toBe(layout);
  });
});

describe('layouts from elsewhere', () => {
  it('drops what it can’t trust', () => {
    expect(parseLibraryLayout({ shelves: [] })).toBeUndefined();
    expect(
      parseLibraryLayout({
        updatedAt: 1,
        sort: 'title',
        unshelved: ['a', 'a', 7],
        shelves: [{ id: 's', name: 'Physics', books: null }, { name: 'No id' }],
      }),
    ).toEqual({
      updatedAt: 1,
      unshelved: ['a'],
      shelves: [{ id: 's', name: 'Physics', books: [] }],
    });
  });

  it('takes the newer one, and agrees on ties', () => {
    const older = { ...EMPTY_LAYOUT, updatedAt: 1 };
    const newer = { ...EMPTY_LAYOUT, updatedAt: 2 };
    expect(newerLayout(older, newer)).toBe(newer);
    expect(newerLayout(newer, older)).toBe(newer);
    const other: LibraryLayout = { ...newer, arranged: true };
    expect(newerLayout(newer, other)).toEqual(newerLayout(other, newer));
  });
});
