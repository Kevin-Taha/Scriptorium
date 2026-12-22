/**
 * Splits a page's text into the sentences read aloud. Pure and DOM-free: it works on the
 * search index's `PageText`, so what is spoken is exactly what is highlighted.
 */
import { type PageText, rangeRects } from '../search/pageText';
import { speechBlocks } from './pageLines';

export interface Sentence {
  page: number;
  /** Offsets into the page's `text`, end exclusive, with surrounding whitespace excluded. */
  start: number;
  end: number;
  text: string;
  /** Where the sentence begins, as a fraction of the page height from its top. */
  y: number;
}

/** Text this close to the top or bottom edge of a page (fractions of its height) is a running header or footer. */
const MARGIN_BAND = 0.07;

/** A sentence ending in one of these continues after its period. */
const ABBREVIATION =
  /(?:\b(?:e\.g|i\.e|etc|vs|cf|al|Fig|Figs|Eq|Eqs|Sec|Ch|No|Dr|Mr|Mrs|Ms|Prof|St)|\b[A-Z])\.$/;
const SPEAKABLE = /[\p{L}\p{N}]/u;

let segmenter: Intl.Segmenter | undefined;

function segments(text: string): { start: number; end: number }[] {
  segmenter ??= new Intl.Segmenter('en', { granularity: 'sentence' });
  const found: { start: number; end: number }[] = [];
  for (const { index, segment } of segmenter.segment(text)) {
    const start = index + (segment.length - segment.trimStart().length);
    const end = index + segment.trimEnd().length;
    if (end <= start) continue;
    const last = found.at(-1);
    // Merge what the segmenter split after an abbreviation, or before a lowercase continuation.
    if (last && (ABBREVIATION.test(text.slice(last.start, last.end)) || /^\p{Ll}/u.test(text[start]))) {
      last.end = end;
    } else found.push({ start, end });
  }
  return found;
}

/**
 * The sentences of a page in reading order. Left out are running headers and footers recognized
 * from the pages `around` this one, any text lying wholly within the top or bottom margin band,
 * and anything with no letters or digits.
 */
export function splitSentences(pageText: PageText, around: readonly PageText[] = []): Sentence[] {
  const sentences: Sentence[] = [];
  const found = speechBlocks(pageText, around).flatMap((block) =>
    segments(pageText.text.slice(block.start, block.end)).map(({ start, end }) => ({
      start: block.start + start,
      end: block.start + end,
    })),
  );
  for (const { start, end } of found) {
    const text = pageText.text.slice(start, end);
    if (!SPEAKABLE.test(text)) continue;
    const rects = rangeRects(pageText, start, end);
    if (rects.length === 0) continue;
    if (rects.every((rect) => rect.y + rect.height <= MARGIN_BAND || rect.y >= 1 - MARGIN_BAND)) continue;
    sentences.push({ page: pageText.page, start, end, text, y: Math.min(...rects.map((rect) => rect.y)) });
  }
  return sentences;
}

/** A click this far (a share of the page) from the nearest line of a sentence still picks it. */
const PICK_SLACK = 0.02;

/**
 * The sentence nearest the point `(x, y)`, given as fractions of the page, or -1 if none is within
 * a line's reach. Points between two lines go to the closer one.
 */
export function sentenceAt(pageText: PageText, sentences: readonly Sentence[], x: number, y: number): number {
  let best = -1;
  let bestDistance = PICK_SLACK;
  sentences.forEach((sentence, index) => {
    for (const rect of rangeRects(pageText, sentence.start, sentence.end)) {
      const dx = Math.max(rect.x - x, 0, x - (rect.x + rect.width));
      const dy = Math.max(rect.y - y, 0, y - (rect.y + rect.height));
      const distance = Math.hypot(dx, dy);
      if (distance <= bestDistance) {
        best = index;
        bestDistance = distance;
      }
    }
  });
  return best;
}
