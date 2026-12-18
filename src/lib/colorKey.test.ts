import { describe, expect, it } from 'vitest';
import { effectiveMeanings, MEANING_NAME_MAX, newerColorKey, parseColorKey } from './colorKey';
import { parseBookData, parseBookFile } from './sync/bookFile';
import { parseColorKeyFile, serializeColorKeyFile } from './sync/colorKeyFile';
import { isEmptyBookData, mergeBookData } from './sync/merge';
import type { BookData } from './storage/repository';
import type { ColorKey } from './types';

const key = (updatedAt: number, name: string, followsShared?: boolean): ColorKey => ({
  meanings: { amber: { icon: 'important', name } },
  updatedAt,
  ...(followsShared && { followsShared }),
});
const data = (colorKey?: ColorKey): BookData => ({
  notes: [],
  highlights: [],
  bookmarks: [],
  tombstones: [],
  ...(colorKey && { colorKey }),
});

describe('parseColorKey', () => {
  it('keeps what it knows and drops the rest', () => {
    expect(
      parseColorKey({
        updatedAt: 5,
        followsShared: 'yes',
        meanings: {
          amber: { icon: 'term', name: 'x'.repeat(100), extra: 1 },
          sage: { icon: 'from-a-newer-version' },
          sky: { name: 'Definitions' },
          teal: { icon: 'term' },
          rose: 'star',
        },
      }),
    ).toEqual({
      updatedAt: 5,
      meanings: { amber: { icon: 'term', name: 'x'.repeat(MEANING_NAME_MAX) }, sky: { name: 'Definitions' } },
    });
  });

  it('rejects a key without an edit time', () => {
    expect(parseColorKey({ meanings: {} })).toBeUndefined();
    expect(parseColorKey(null)).toBeUndefined();
  });
});

describe('which key applies', () => {
  const shared = key(1, 'Shared');

  it('uses the shared key unless the book has its own', () => {
    expect(effectiveMeanings(shared, undefined).amber?.name).toBe('Shared');
    expect(effectiveMeanings(shared, key(2, 'Book')).amber?.name).toBe('Book');
    expect(effectiveMeanings(shared, key(2, 'Book', true)).amber?.name).toBe('Shared');
    expect(effectiveMeanings(undefined, undefined)).toEqual({});
  });
});

describe('merging', () => {
  it('keeps the newest key in either order, ties included', () => {
    const older = key(1, 'a');
    const newer = key(2, 'b');
    expect(newerColorKey(older, newer)).toBe(newer);
    expect(newerColorKey(newer, older)).toBe(newer);
    expect(newerColorKey(key(3, 'a'), key(3, 'b'))).toEqual(newerColorKey(key(3, 'b'), key(3, 'a')));
  });

  it('carries a book’s key through merges and files', () => {
    const merged = mergeBookData([data(key(2, 'new')), data(), data(key(1, 'old'))]);
    expect(merged.colorKey?.meanings.amber?.name).toBe('new');
    expect(parseBookData(JSON.parse(JSON.stringify(merged)), 'book').colorKey).toEqual(merged.colorKey);
    expect(isEmptyBookData(data(key(1, 'a')))).toBe(false);
    expect('colorKey' in mergeBookData([data()])).toBe(false);
  });

  it('round-trips the shared key file and skips newer or foreign files', () => {
    const text = serializeColorKeyFile({ id: 'laptop', name: 'Laptop' }, key(4, 'Mine'));
    expect(parseColorKeyFile(text)).toEqual(key(4, 'Mine'));
    expect(parseColorKeyFile(text.replace('"version":1', '"version":2'))).toBeNull();
    expect(parseColorKeyFile('{')).toBeNull();
    expect(parseBookFile(JSON.parse(text))).toBeNull();
  });
});
