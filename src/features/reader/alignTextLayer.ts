/**
 * pdf.js draws each run of text in a stand-in font, stretched evenly to the printed width, so words
 * drift in the middle of justified lines. This moves every word to where the page draws it, using
 * letter spacing in ems so the correction holds at any zoom. The text itself is unchanged.
 */

import { normalizeUnicode, OPS, type PDFPageProxy, type TextLayer } from 'pdfjs-dist';
import { readDrawnChars } from '@/lib/pdf/glyphRuns';
import { type ItemLike, placeWords, type WordSpan } from '@/lib/pdf/wordSpans';

/** Font size used to measure the stand-in font; results are divided back into ems. */
const MEASURE_PX = 100;
type TextContent = Awaited<ReturnType<PDFPageProxy['getTextContent']>>;
/** Smaller differences (in ems) aren't worth a change. */
const TOLERANCE_EM = 0.01;

export async function alignTextLayer(
  page: PDFPageProxy,
  textLayer: TextLayer,
  content: TextContent,
  isCurrent: () => boolean,
): Promise<void> {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return;
  const list = await page.getOperatorList();
  if (!isCurrent()) return;
  const chars = readDrawnChars(
    list,
    OPS,
    (name) => (page.commonObjs.has(name) ? page.commonObjs.get(name) : null),
    normalizeUnicode,
  );
  // pdf.js makes one div per item that has a string, in order.
  const items = content.items.filter((item) => 'str' in item) as ItemLike[];
  textLayer.textDivs.forEach((div, i) => {
    const item = items[i];
    if (!item || div.textContent !== item.str) return;
    const words = placeWords(item, chars);
    if (!words) return;
    context.font = `${MEASURE_PX}px ${div.style.fontFamily}`;
    spaceWords(div, item.str, words, (text) => context.measureText(text).width / MEASURE_PX);
  });
}

/**
 * Rebuilds a text div as runs of words and gaps, each letter-spaced to its printed width.
 * `measure` gives a string's natural width in ems.
 */
export function spaceWords(
  div: HTMLElement,
  text: string,
  words: readonly WordSpan[],
  measure: (text: string) => number,
): void {
  // The div is scaled so that its natural width spans the whole item.
  const total = measure(text);
  const pieces: (Node | string)[] = [];
  let offset = 0;
  /** Where the pieces so far actually end, in ems, including corrections that were too small to make. */
  let reached = 0;
  const add = (end: number, to: number) => {
    if (end === offset) return;
    const piece = text.slice(offset, end);
    const natural = measure(piece);
    const spacing = (to * total - reached - natural) / piece.length;
    if (Math.abs(spacing) < TOLERANCE_EM) {
      pieces.push(piece);
      reached += natural;
    } else {
      // A custom element, so none of the text layer's span styles apply to it.
      const run = document.createElement('text-run');
      run.style.letterSpacing = `${spacing.toFixed(4)}em`;
      run.textContent = piece;
      pieces.push(run);
      reached = to * total;
    }
    offset = end;
  };
  for (const word of words) {
    add(word.start, word.from);
    add(word.end, word.to);
  }
  if (offset < text.length) pieces.push(text.slice(offset));
  div.replaceChildren(...pieces);
}
