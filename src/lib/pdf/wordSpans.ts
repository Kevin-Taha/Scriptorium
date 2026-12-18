/** Matches the words of a pdf.js text item to the characters drawn on the page. Pure and DOM-free. */

import type { DrawnChar } from './glyphRuns';

export interface ItemLike {
  str: string;
  transform: readonly number[];
  width: number;
  height: number;
  dir?: string;
}

/** A word as string offsets into the item, placed as fractions of the item's width. */
export interface WordSpan {
  start: number;
  end: number;
  from: number;
  to: number;
}

/** Characters this far off the item's baseline (in font sizes) belong to another line. */
const BASELINE_SLACK = 0.3;

/**
 * Where each word of `item` really sits, or null when the drawn characters don't account for the
 * item exactly (the layer then keeps pdf.js's even stretch).
 */
export function placeWords(item: ItemLike, chars: readonly DrawnChar[]): WordSpan[] | null {
  const [a, b, c, d, x, y] = item.transform;
  const length = Math.hypot(a, b);
  const size = Math.hypot(c, d) || item.height;
  if (!length || !size || !(item.width > 0) || item.dir === 'rtl') return null;
  const ux = a / length;
  const uy = b / length;

  const onLine: { char: string; from: number; to: number }[] = [];
  for (const drawn of chars) {
    const dx = drawn.x - x;
    const dy = drawn.y - y;
    if (Math.abs(dy * ux - dx * uy) > size * BASELINE_SLACK) continue;
    const from = dx * ux + dy * uy;
    if (from < -size * 0.5 || from > item.width + size * 0.5 || !drawn.char.trim()) continue;
    onLine.push({ char: drawn.char, from, to: (drawn.endX - x) * ux + (drawn.endY - y) * uy });
  }
  onLine.sort((left, right) => left.from - right.from);

  const wanted = item.str.replace(/\s+/g, '');
  const line = onLine.map((drawn) => drawn.char).join('');
  // Neighbors within the slack can spell the same thing: take the match starting nearest the item.
  let found = -1;
  for (let at = wanted ? line.indexOf(wanted) : -1; at >= 0; at = line.indexOf(wanted, at + 1)) {
    if (found < 0 || Math.abs(onLine[at].from) < Math.abs(onLine[found].from)) found = at;
  }
  // Offsets below count UTF-16 units, so every drawn character must be one unit.
  if (found < 0 || onLine.some((drawn) => drawn.char.length !== 1)) return null;

  let next = found;
  return Array.from(item.str.matchAll(/\S+/g), (match) => {
    const first = onLine[next];
    next += match[0].length;
    const last = onLine[next - 1];
    return {
      start: match.index,
      end: match.index + match[0].length,
      from: first.from / item.width,
      to: last.to / item.width,
    };
  });
}
