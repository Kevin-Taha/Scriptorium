import type { ColorMeanings, Highlight, NoteColor } from '@/lib/types';

/** Height of a margin mark, plus the gap under it. */
const MARK_STEP = 19;

export interface PageMark {
  id: string;
  color: NoteColor;
  /** Pixels from the top of the page. */
  top: number;
}

/**
 * Where to put the margin marks of a page's highlights (given top to bottom): level with each
 * passage's first line, moved down rather than overlapping. Highlights of one colour on one line
 * share a mark, and colours without an icon get none.
 */
export function pageMarks(highlights: Highlight[], meanings: ColorMeanings, pageHeight: number): PageMark[] {
  const marks: PageMark[] = [];
  const lines: { color: NoteColor; y: number }[] = [];
  let next = 0;
  for (const highlight of highlights) {
    const line = highlight.rects[0];
    if (!line || !meanings[highlight.color]?.icon) continue;
    const y = (line.y + line.h / 2) * pageHeight;
    if (lines.some((seen) => seen.color === highlight.color && Math.abs(seen.y - y) < 4)) continue;
    lines.push({ color: highlight.color, y });
    const top = Math.max(next, y - (MARK_STEP - 1) / 2);
    marks.push({ id: highlight.id, color: highlight.color, top });
    next = top + MARK_STEP;
  }
  return marks;
}
