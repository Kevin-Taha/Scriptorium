import { describe, expect, it } from 'vitest';
import { buildPageText, type TextItemLike } from '../search/pageText';
import { splitSentences } from './sentences';

const line = (str: string, y: number): TextItemLike => ({
  str,
  transform: [10, 0, 0, 10, 72, y],
  width: str.length * 5,
  height: 10,
  hasEOL: true,
});

/** A page of body text, one item per line, starting well inside the margins. */
const makePage = (page: number, ...lines: string[]) =>
  buildPageText(
    page,
    lines.map((str, i) => line(str, 600 - i * 14)),
  );

const texts = (lines: string[]) => splitSentences(makePage(1, ...lines)).map((s) => s.text);

describe('splitSentences', () => {
  it('splits on sentence ends, across lines', () => {
    const lines = ['The first sentence ends here. The second', 'runs onto a new line! Is there a third?'];
    expect(texts(lines)).toEqual([
      'The first sentence ends here.',
      'The second runs onto a new line!',
      'Is there a third?',
    ]);
  });

  it('keeps abbreviations and lowercase continuations inside a sentence', () => {
    expect(texts(['See Fig. 3 for details, e.g. the curve. Then move on.'])).toEqual([
      'See Fig. 3 for details, e.g. the curve.',
      'Then move on.',
    ]);
  });

  it('reports offsets that slice back to the text, and where the sentence starts on the page', () => {
    const page = makePage(2, 'Alpha beta. Gamma delta.');
    const [first, second] = splitSentences(page);
    expect(page.text.slice(second.start, second.end)).toBe('Gamma delta.');
    expect(first.page).toBe(2);
    expect(first.y).toBeGreaterThan(0.2);
    expect(first.y).toBeLessThan(0.3);
  });

  it('skips running headers, footers and page numbers but not body text', () => {
    const page = buildPageText(1, [
      line('Chapter 3: Running Header.', 780),
      line('Body text sits well inside the page.', 400),
      line('42', 20),
    ]);
    expect(splitSentences(page).map((s) => s.text)).toEqual(['Body text sits well inside the page.']);
  });

  it('skips fragments with nothing to say', () => {
    expect(texts(['— — —. Real words follow.'])).toEqual(['Real words follow.']);
  });

  it('returns nothing for an empty page', () => {
    expect(splitSentences(makePage(1))).toEqual([]);
  });
});
