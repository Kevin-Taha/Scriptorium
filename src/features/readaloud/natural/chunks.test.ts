import { describe, expect, it } from 'vitest';
import { splitForModel } from './chunks';

describe('splitForModel', () => {
  it('leaves a short sentence whole', () => {
    expect(splitForModel('A short sentence.')).toEqual(['A short sentence.']);
  });

  it('cuts a long sentence at clause marks, keeping every word', () => {
    const text = `${'alpha beta gamma, '.repeat(8)}delta epsilon zeta, ${'eta theta iota; '.repeat(8)}end.`;
    const pieces = splitForModel(text, 100);
    expect(pieces.length).toBeGreaterThan(2);
    for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(100);
    expect(pieces.join(' ').replace(/\s+/g, ' ')).toBe(text.replace(/\s+/g, ' ').trim());
    expect(pieces[0]).toMatch(/,$/);
  });

  it('cuts at a space when there is no clause mark, and mid-word only as a last resort', () => {
    expect(splitForModel('word '.repeat(30).trim(), 50).every((piece) => piece.length <= 50)).toBe(true);
    expect(splitForModel('x'.repeat(130), 50).map((piece) => piece.length)).toEqual([50, 50, 30]);
  });
});
