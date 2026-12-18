// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { spaceWords } from './alignTextLayer';

vi.mock('pdfjs-dist', () => ({ OPS: {}, normalizeUnicode: (text: string) => text }));

/** Every character half an em wide. */
const measure = (text: string) => text.length * 0.5;

describe('spaceWords', () => {
  it('spaces words and gaps to their printed widths without changing the text', () => {
    const div = document.createElement('span');
    spaceWords(
      div,
      'ab cd',
      [
        { start: 0, end: 2, from: 0, to: 0.4 },
        { start: 3, end: 5, from: 0.72, to: 1 },
      ],
      measure,
    );
    expect(div.textContent).toBe('ab cd');
    // The gap is printed 0.8em wide against 0.5em natural; "cd" 0.7em against 1em.
    expect(
      [...div.querySelectorAll('text-run')].map((run) => [run.textContent, run.getAttribute('style')]),
    ).toEqual([
      [' ', 'letter-spacing: 0.3em;'],
      ['cd', 'letter-spacing: -0.15em;'],
    ]);
  });

  it('does not let corrections too small to make add up along the line', () => {
    const div = document.createElement('span');
    const text = Array.from({ length: 12 }, () => 'abcd').join(' ');
    // Every word is printed a hair wider than the tolerance can see.
    const total = measure(text);
    const words = Array.from({ length: 12 }, (_, i) => ({
      start: i * 5,
      end: i * 5 + 4,
      from: (i * 2.532) / total,
      to: (i * 2.532 + 2.032) / total,
    }));
    spaceWords(div, text, words, measure);
    expect(div.querySelectorAll('text-run').length).toBeGreaterThan(0);
  });
});
