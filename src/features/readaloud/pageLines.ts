/**
 * Decides which stretches of a page's text are read, from where its lines sit. Skipping is
 * deliberately strict: a line that might be part of the book is read.
 */
import { type PageText, rangeRects } from '../search/pageText';

/** How far to look on each side of a page for the same running header or footer. */
export const NEIGHBOR_PAGES = 4;
/** A running header or footer is on at least this many pages, this one included. */
const MIN_PAGES = 3;
/** Only the first and last line of a page, this close to its edge, can be one. */
const EDGE_ZONE = 0.12;
/** It stands at least this many line heights clear of the body text. */
const CLEARANCE = 0.8;
/** The same line on another page sits within this share of the page height. */
const SAME_HEIGHT = 0.01;
/** A line starting like this numbers a part of the book, so it is read even if it counts up with the pages. */
const NUMBERED_ITEM =
  /^(?:answer|definition|example|exercise|figure|lemma|problem|question|solution|step|table|theorem)\s+\d/i;

interface Line {
  top: number;
  bottom: number;
  /** Offsets into the page's text, one per text item. */
  spans: { start: number; end: number }[];
}

/** The page's text items grouped by the line they sit on, in reading order of the text. */
function pageLines(pageText: PageText): Line[] {
  const lines: Line[] = [];
  const { runs } = pageText;
  for (let i = 0; i < runs.length; i += 2) {
    const span = { start: runs[i], end: runs[i] + runs[i + 1] };
    const [rect] = rangeRects(pageText, span.start, span.end);
    if (!rect) continue;
    const middle = rect.y + rect.height / 2;
    const line = lines.find((other) => middle > other.top && middle < other.bottom);
    if (line) {
      line.top = Math.min(line.top, rect.y);
      line.bottom = Math.max(line.bottom, rect.y + rect.height);
      line.spans.push(span);
    } else lines.push({ top: rect.y, bottom: rect.y + rect.height, spans: [span] });
  }
  return lines;
}

/** The lines that could be a running header or footer: outermost, near the edge and standing apart. */
function edgeLines(lines: readonly Line[]): Line[] {
  const [first, second] = [...lines].sort((a, b) => a.top - b.top);
  const [last, previous] = [...lines].sort((a, b) => b.bottom - a.bottom);
  const apart = (line: Line, gap: number) => gap >= (line.bottom - line.top) * CLEARANCE;
  const found: Line[] = [];
  if (second && first.bottom <= EDGE_ZONE && apart(first, second.top - first.bottom)) found.push(first);
  if (previous && last.top >= 1 - EDGE_ZONE && apart(last, last.top - previous.bottom)) found.push(last);
  return found;
}

const lineText = (pageText: PageText, line: Line): string =>
  line.spans.map(({ start, end }) => pageText.text.slice(start, end).trim()).join(' ');

/** A line's text with its whole numbers taken out. Dotted ones ("3.1") stay: they name things. */
function shape(pageText: PageText, line: Line): { words: string; numbers: number[] } {
  const numbers: number[] = [];
  const words = lineText(pageText, line).replace(/(?<![\d.])\d+(?!\.?\d)/g, (number) => {
      numbers.push(Number(number));
      return '#';
    });
  return { words, numbers };
}

/** A nearby page and the lines on it that could be running headers or footers. */
interface Neighbor {
  text: PageText;
  lines: Line[];
}

/** Whether `line` recurs on enough of the pages around, its numbers either fixed or counting pages. */
function recurs(pageText: PageText, line: Line, around: readonly Neighbor[]): boolean {
  if (NUMBERED_ITEM.test(lineText(pageText, line))) return false;
  const mine = shape(pageText, line);
  let pages = 1;
  for (const other of around) {
    const apart = other.text.page - pageText.page;
    const matches = other.lines.some((candidate) => {
      if (Math.abs(candidate.top - line.top) > SAME_HEIGHT) return false;
      const theirs = shape(other.text, candidate);
      return (
        theirs.words === mine.words &&
        theirs.numbers.every((n, i) => n === mine.numbers[i] || n - mine.numbers[i] === apart)
      );
    });
    if (matches) pages++;
  }
  return pages >= MIN_PAGES;
}

const lowerQuartile = (values: number[]): number =>
  values.sort((a, b) => a - b)[(values.length - 1) >> 2] ?? 0;

/** A line ending like this carries on, or has already ended its sentence. */
const PUNCTUATED = /[.!?:;,…]["'”’)\]]*$/;

/**
 * The stretches of `pageText` to split into sentences, in order. Running headers and footers found
 * on the pages `around` are left out, and a stretch also ends where a line without punctuation is
 * followed by an unusually large gap, so a heading doesn't run into the paragraph below it.
 */
export function speechBlocks(
  pageText: PageText,
  around: readonly PageText[],
): { start: number; end: number }[] {
  const lines = pageLines(pageText);
  const others = around
    .filter((text) => text.page !== pageText.page)
    .map((text) => ({ text, lines: edgeLines(pageLines(text)) }));
  const skipped = edgeLines(lines).filter((line) => recurs(pageText, line, others));

  const cuts = skipped.flatMap((line) => line.spans);
  const gaps = lines.slice(1).map((line, i) => line.top - lines[i].bottom);
  const usual = lowerQuartile(gaps.filter((gap) => gap > 0));
  lines.slice(1).forEach((_, i) => {
    const above = lines[i];
    const height = above.bottom - above.top;
    const end = Math.max(...above.spans.map((span) => span.end));
    if (
      gaps[i] > Math.max(height * 0.6, usual * 1.6) &&
      !PUNCTUATED.test(pageText.text.slice(0, end).trimEnd())
    ) {
      cuts.push({ start: end, end });
    }
  });

  const blocks: { start: number; end: number }[] = [];
  let from = 0;
  for (const cut of cuts.sort((a, b) => a.start - b.start)) {
    if (cut.start > from) blocks.push({ start: from, end: cut.start });
    from = Math.max(from, cut.end);
  }
  if (from < pageText.text.length) blocks.push({ start: from, end: pageText.text.length });
  return blocks;
}
