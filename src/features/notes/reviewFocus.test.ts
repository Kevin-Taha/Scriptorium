import { describe, expect, it } from 'vitest';
import type { AnnotationItem } from './annotations';
import { adjacentItem, latestItem, neighborItem } from './reviewFocus';

function item(id: string, page: number, createdAt = 1): AnnotationItem {
  const note = {
    id,
    docId: 'book',
    page,
    y: 0.5,
    text: id,
    color: 'amber' as const,
    createdAt,
    updatedAt: createdAt,
  };
  return { kind: 'note', id, page, y: note.y, createdAt: note.createdAt, note };
}

describe('review focus across the complete filtered list', () => {
  const items = [item('a', 1), item('b', 20), item('c', 50)];

  it('finds the newest item without changing reading order and breaks ties in that order', () => {
    const newest = item('new', 20, 3);
    const visible = [items[0], newest, item('tie', 30, 3), items[2]];
    expect(latestItem(visible)).toBe(newest);
    expect(adjacentItem(visible, 'new', -1)).toBe(items[0]);
    expect(latestItem([])).toBeUndefined();
  });

  it('starts at either end and moves across page boundaries', () => {
    expect(adjacentItem(items, undefined, 1)?.id).toBe('a');
    expect(adjacentItem(items, undefined, -1)?.id).toBe('c');
    expect(adjacentItem(items, 'a', 1)?.id).toBe('b');
    expect(adjacentItem(items, 'c', -1)?.id).toBe('b');
    expect(adjacentItem(items, 'c', 1)?.id).toBe('c');
    expect(adjacentItem([], undefined, 1)).toBeUndefined();
  });

  it('chooses a neighbor after deletion', () => {
    expect(neighborItem(items, 'a')?.id).toBe('b');
    expect(neighborItem(items, 'c')?.id).toBe('b');
    expect(neighborItem(items, 'missing')).toBeUndefined();
  });
});
