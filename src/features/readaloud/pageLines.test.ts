import { describe, expect, it } from 'vitest';
import { buildPageText } from '../search/pageText';
import { splitSentences } from './sentences';

/** A page from `[text, baseline]` lines; the page is 792 high, measured from the bottom. */
function page(number: number, lines: [string, number][]) {
  return buildPageText(
    number,
    lines.map(([str, y]) => ({
      str,
      transform: [10, 0, 0, 10, 72, y],
      width: str.length * 5,
      height: 10,
      hasEOL: true,
    })),
  );
}

const BODY: [string, number][] = [
  ['The ball falls', 600],
  ['toward the ground.', 586],
];
/** 9% from the edges: outside the 7% margin band, so only repetition can skip these. */
const TOP = 715;
const BOTTOM = 72;

/** What is read from the third of five pages whose lines are made by `lines`. */
function read(lines: (n: number) => [string, number][]) {
  const pages = [1, 2, 3, 4, 5].map((n) => page(n, lines(n)));
  return splitSentences(pages[2], pages).map((s) => s.text);
}
const PROSE = 'The ball falls toward the ground.';

describe('running headers and footers', () => {
  it('skips a repeated header, without fusing it to the first sentence', () => {
    expect(read(() => [['Chapter 1: Kinematics', TOP], ...BODY])).toEqual([PROSE]);
  });

  it('skips a header with a counting page number, and a bare page number', () => {
    expect(read((n) => [[`${n + 40} Motion`, TOP], ...BODY, [`${n + 40}`, BOTTOM]])).toEqual([PROSE]);
  });

  it('skips headers that alternate between left and right pages', () => {
    expect(read((n) => [[n % 2 ? 'Kinematics' : 'Physics', TOP], ...BODY])).toEqual([PROSE]);
  });

  it.each([
    ['is numbered like an example', (n: number): [string, number][] => [[`Example 3.${n}`, TOP], ...BODY]],
    ['has a number that jumps about', (n: number): [string, number][] => [[`Answer ${n * 7}`, TOP], ...BODY]],
    ['numbers a problem on each page', (n: number): [string, number][] => [[`Problem ${n}`, TOP], ...BODY]],
    [
      'is on only two pages',
      (n: number): [string, number][] => [
        [n === 2 || n === 3 ? 'Summary' : `Part ${'abcde'[n - 1]}`, TOP],
        ...BODY,
      ],
    ],
    [
      'is not set apart from the body',
      (): [string, number][] => [
        ['Exercises', TOP],
        ['Solve these.', TOP - 14],
      ],
    ],
    ['is away from the page edge', (): [string, number][] => [['Exercises', 660], ...BODY]],
  ])('reads a top line that %s', (_, lines) => {
    expect(read(lines).join(' ')).toContain(lines(3)[0][0]);
  });

  it('reads everything when there are no pages to compare with', () => {
    const only = page(1, [['Kinematics', TOP], ...BODY]);
    expect(splitSentences(only).map((s) => s.text)).toEqual(['Kinematics', PROSE]);
  });
});

describe('line gaps', () => {
  it('keeps a heading apart from the paragraph below, but not wrapped lines', () => {
    const text = page(1, [
      ['Free fall', 650],
      ['An object falls', 610],
      ['under gravity', 596],
      ['alone.', 582],
    ]);
    expect(splitSentences(text).map((s) => s.text)).toEqual([
      'Free fall',
      'An object falls under gravity alone.',
    ]);
  });
});
