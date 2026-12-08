import { describe, expect, it } from 'vitest';
import { imageFigures } from './pageFigures';

describe('PDF image figures', () => {
  it('uses the fourth corner of a rotated image when computing its bounds', () => {
    const figures = imageFigures(Float32Array.from([0.25, 0.125, 0.125, 0.375, 0.75, 0.25]));
    expect(figures).toEqual([{ label: 'Figure', rect: { x: 0.125, y: 0.125, w: 0.625, h: 0.375 } }]);
  });

  it('ignores a full-page scan and a small decorative image', () => {
    const figures = imageFigures(Float32Array.from([0, 0, 0, 1, 1, 0, 0.05, 0.05, 0.05, 0.07, 0.07, 0.05]));
    expect(figures).toEqual([]);
  });
});
