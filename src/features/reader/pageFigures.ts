import type { PageRect } from '@/lib/types';
import { clamp } from '@/lib/util';

export interface DetectedFigure {
  rect: PageRect;
  label: string;
}

interface TextLine extends PageRect {
  text: string;
}

const CAPTION = /^(fig(?:ure)?\.?\s+\d+(?:[.-]\d+)*)(?:[.:]\s|[.:]?$)/i;
const MIN_WIDTH = 0.1;
const MIN_HEIGHT = 0.045;
const MAX_CAPTION_GAP = 0.36;

/** PDF.js records three corners per image, already normalized to the rendered page. */
export function imageFigures(coordinates: unknown): DetectedFigure[] {
  if (!isNumericArray(coordinates)) return [];
  const points = coordinates;
  const figures: DetectedFigure[] = [];
  for (let i = 0; i + 5 < points.length; i += 6) {
    const [x1, y1, x2, y2, x3, y3] = Array.from({ length: 6 }, (_, index) => points[i + index]);
    const x4 = x2 + x3 - x1;
    const y4 = y2 + y3 - y1;
    const x = clamp(Math.min(x1, x2, x3, x4), 0, 1);
    const y = clamp(Math.min(y1, y2, y3, y4), 0, 1);
    const w = clamp(Math.max(x1, x2, x3, x4), 0, 1) - x;
    const h = clamp(Math.max(y1, y2, y3, y4), 0, 1) - y;
    // Exclude icons, rules, and full-page image scans.
    if (!(w >= MIN_WIDTH && h >= MIN_HEIGHT) || (w >= 0.8 && h >= 0.75)) continue;
    const rect = { x, y, w, h };
    if (!figures.some((figure) => overlap(rect, figure.rect) > 0.95 * w * h)) {
      figures.push({ rect, label: 'Figure' });
    }
  }
  return figures;
}

function isNumericArray(value: unknown): value is ArrayLike<number> {
  return (
    ArrayBuffer.isView(value) &&
    'length' in value &&
    typeof value.length === 'number' &&
    (value.length === 0 || (0 in value && typeof value[0] === 'number'))
  );
}

/** An untagged vector figure has no image object. Find it only in the prose-free band above a caption. */
export function detectPageFigures(
  canvas: HTMLCanvasElement,
  textLayer: HTMLElement,
  coordinates: unknown,
): DetectedFigure[] {
  const figures = imageFigures(coordinates);
  // The text layer concatenates spans without line breaks; the actual caption match is line-based.
  if (!/fig(?:ure|\.)\s*\d/i.test(textLayer.textContent ?? '')) return figures;
  const lines = readLines(textLayer, canvas.getBoundingClientRect());
  for (const caption of lines) {
    const label = CAPTION.exec(caption.text)?.[1];
    if (!label) continue;

    const above = lines.filter((line) => line.y < caption.y && line.y > caption.y - MAX_CAPTION_GAP);
    const prose = above.filter((line) => line.w >= 0.33 && line.text.length > 25);
    const margin = Math.min(...prose.map((line) => line.x), caption.x);
    // Include short paragraph endings at the prose margin, without treating axis labels as prose.
    const previous = above.filter(
      (line) =>
        prose.includes(line) || (Math.abs(line.x - margin) < 0.04 && /\p{L}\s+\p{L}/u.test(line.text)),
    );
    const top = Math.max(0, caption.y - MAX_CAPTION_GAP, ...previous.map((line) => line.y + line.h + 0.006));
    const bottom = caption.y - 0.006;
    if (bottom - top < MIN_HEIGHT) continue;
    const band = { x: 0.04, y: top, w: 0.92, h: bottom - top };
    const embedded = figures.find(
      (figure) => overlap(band, figure.rect) > figure.rect.w * figure.rect.h * 0.85,
    );
    if (embedded) {
      embedded.label = label;
      continue;
    }
    const rect = inkBounds(canvas, band);
    if (rect && !figures.some((figure) => overlap(rect, figure.rect) > 0.4 * rect.w * rect.h)) {
      figures.push({ rect, label });
    }
  }
  return figures;
}

function readLines(layer: HTMLElement, page: DOMRect): TextLine[] {
  if (!page.width || !page.height) return [];
  const lines: TextLine[] = [];
  for (const span of layer.querySelectorAll('span[role="presentation"]')) {
    const text = span.textContent?.trim();
    if (!text) continue;
    const box = span.getBoundingClientRect();
    const x = (box.left - page.left) / page.width;
    const y = (box.top - page.top) / page.height;
    const w = box.width / page.width;
    const h = box.height / page.height;
    const last = lines.at(-1);
    if (last && Math.abs(y - last.y) < 0.004 && x >= last.x && x <= last.x + last.w + 0.025) {
      last.w = Math.max(last.w, x + w - last.x);
      last.h = Math.max(last.h, y + h - last.y);
      last.text += ` ${text}`;
    } else {
      lines.push({ x, y, w, h, text });
    }
  }
  return lines;
}

function overlap(a: PageRect, b: PageRect): number {
  return (
    Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  );
}

function inkBounds(canvas: HTMLCanvasElement, band: PageRect): PageRect | null {
  // Sample just the candidate band, at fixed resolution regardless of zoom or DPR.
  const sample = document.createElement('canvas');
  sample.width = 288;
  sample.height = Math.ceil(288 * band.h);
  const { width, height } = sample;
  const ctx = sample.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(
    canvas,
    band.x * canvas.width,
    band.y * canvas.height,
    band.w * canvas.width,
    band.h * canvas.height,
    0,
    0,
    width,
    height,
  );
  const { data } = ctx.getImageData(0, 0, width, height);
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128 || Math.min(data[i], data[i + 1], data[i + 2]) > 200) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  // Ink brought in from a neighboring paragraph or a full-bleed background is not a figure.
  if (left < 2 || right >= width - 2 || top === 0 || bottom >= height - 1) return null;
  const w = (band.w * (right - left + 1)) / width;
  const h = (band.h * (bottom - top + 1)) / height;
  if (w < MIN_WIDTH || h < MIN_HEIGHT) return null;
  const x = band.x + (band.w * left) / width;
  const y = band.y + (band.h * top) / height;
  return { x, y, w, h };
}
