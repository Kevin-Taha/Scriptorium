import { describe, expect, it } from 'vitest';
import type { Highlight, NoteColor } from '@/lib/types';
import { pageMarks } from './pageMarks';

const highlight = (id: string, y: number, color: NoteColor = 'amber'): Highlight => ({
  id,
  docId: 'book',
  page: 1,
  rects: [{ x: 0.1, y, w: 0.5, h: 0.02 }],
  text: id,
  color,
  createdAt: 0,
  updatedAt: 0,
});
const meanings = {
  amber: { icon: 'important' as const },
  sage: { icon: 'term' as const },
  sky: { name: 'Plain' },
};

describe('margin marks', () => {
  it('marks only colours that have an icon', () => {
    const marks = pageMarks(
      [highlight('a', 0.1), highlight('b', 0.3, 'sky'), highlight('c', 0.5, 'rose')],
      meanings,
      1000,
    );
    expect(marks.map((m) => m.id)).toEqual(['a']);
    expect(marks[0].top).toBe(101);
  });

  it('shares a mark between same-colour highlights on one line and stacks other colours', () => {
    const marks = pageMarks(
      [highlight('a', 0.1), highlight('b', 0.1), highlight('c', 0.1, 'sage')],
      meanings,
      1000,
    );
    expect(marks.map((m) => m.id)).toEqual(['a', 'c']);
    expect(marks[1].top - marks[0].top).toBe(19);
  });
});
