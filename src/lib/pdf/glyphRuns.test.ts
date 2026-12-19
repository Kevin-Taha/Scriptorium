import { describe, expect, it } from 'vitest';
import { readDrawnChars } from './glyphRuns';
import { placeWords } from './wordSpans';

const OPS = Object.fromEntries(
  [
    'save',
    'restore',
    'transform',
    'beginText',
    'setTextMatrix',
    'setCharSpacing',
    'setWordSpacing',
    'setHScale',
    'setLeading',
    'setTextRise',
    'setFont',
    'setGState',
    'moveText',
    'setLeadingMoveText',
    'nextLine',
    'showText',
    'paintFormXObjectBegin',
    'paintFormXObjectEnd',
    'beginAnnotation',
    'endAnnotation',
  ].map((name, i) => [name, i + 1]),
);

const glyphs = (text: string, width = 500) =>
  Array.from(text, (unicode) => ({ unicode, width, isSpace: unicode === ' ' }));

function read(...calls: [string, ...unknown[]][]) {
  return readDrawnChars(
    { fnArray: calls.map(([name]) => OPS[name]), argsArray: calls.map(([, ...args]) => args) },
    OPS,
    () => ({ fontMatrix: [0.001, 0, 0, 0.001, 0, 0] }),
    (text) => text.replace('\ufb01', 'fi'),
  );
}

/** A justified line: 10pt, every glyph 5 units wide, spaces stretched by 3. */
const justified = read(
  ['beginText'],
  ['setFont', 'f', 10],
  ['setTextMatrix', [1, 0, 0, 1, 100, 700]],
  ['setWordSpacing', 3],
  ['showText', glyphs('ab cd')],
);

describe('readDrawnChars', () => {
  it('advances by glyph widths, word spacing and kerning adjustments', () => {
    expect(justified.map((c) => [c.char, c.x])).toEqual([
      ['a', 100],
      ['b', 105],
      [' ', 110],
      ['c', 118],
      ['d', 123],
    ]);
    const kerned = read(
      ['beginText'],
      ['setFont', 'f', 10],
      ['showText', [...glyphs('a'), -200, ...glyphs('b')]],
    );
    expect(kerned[1].x).toBe(7);
  });

  it('follows the transform and line moves, and restores state', () => {
    const chars = read(
      ['save'],
      ['transform', 2, 0, 0, 2, 0, 0],
      ['beginText'],
      ['setFont', 'f', 10],
      ['setLeadingMoveText', 10, -12],
      ['showText', glyphs('a')],
      ['nextLine'],
      ['showText', glyphs('b')],
      ['restore'],
    );
    expect(chars.map((c) => [c.x, c.y])).toEqual([
      [20, -24],
      [20, -48],
    ]);
  });

  it('keeps characters pdf.js leaves alone, such as an ellipsis', () => {
    const chars = read(['beginText'], ['setFont', 'f', 10], ['showText', glyphs('\u2026')]);
    expect(chars.map((c) => c.char)).toEqual(['\u2026']);
  });

  it('splits a ligature into its letters', () => {
    const chars = read(['beginText'], ['setFont', 'f', 10], ['showText', glyphs('\ufb01', 1000)]);
    expect(chars.map((c) => [c.char, c.x, c.endX])).toEqual([
      ['f', 0, 5],
      ['i', 5, 10],
    ]);
  });
});

describe('placeWords', () => {
  const item = { str: 'ab cd', transform: [10, 0, 0, 10, 100, 700], width: 28, height: 10 };

  it('gives each word its printed position within the item', () => {
    expect(placeWords(item, justified)).toEqual([
      { start: 0, end: 2, from: 0, to: 10 / 28 },
      { start: 3, end: 5, from: 18 / 28, to: 1 },
    ]);
  });

  it('takes the match nearest the item, not an identical neighbor', () => {
    const twice = read(['beginText'], ['setFont', 'f', 10], ['showText', glyphs('aa')]);
    const second = { str: 'a', transform: [10, 0, 0, 10, 5, 0], width: 5, height: 10 };
    expect(placeWords(second, twice)).toEqual([{ start: 0, end: 1, from: 0, to: 1 }]);
  });

  it('leaves an item alone when the drawn characters do not account for it', () => {
    expect(placeWords({ ...item, str: 'ab zz' }, justified)).toBeNull();
    expect(placeWords({ ...item, transform: [10, 0, 0, 10, 100, 500] }, justified)).toBeNull();
  });
});
