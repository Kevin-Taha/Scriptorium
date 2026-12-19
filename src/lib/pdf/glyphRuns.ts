/**
 * Where a page actually draws each character, read from its operator list. This repeats the text
 * positioning arithmetic of pdf.js's canvas renderer without painting anything, so the text layer
 * can be lined up with the printed words. Pure and DOM-free.
 */

/** One character in PDF space: where it starts and ends along its baseline. */
export interface DrawnChar {
  char: string;
  x: number;
  y: number;
  endX: number;
  endY: number;
}

interface FontLike {
  fontMatrix?: number[];
  vertical?: boolean;
}

interface GlyphLike {
  unicode: string;
  width: number;
  isSpace: boolean;
}

export interface OperatorListLike {
  fnArray: ArrayLike<number>;
  argsArray: ArrayLike<unknown>;
}

type Matrix = [number, number, number, number, number, number];

interface TextState {
  ctm: Matrix;
  textMatrix: Matrix;
  x: number;
  y: number;
  lineX: number;
  lineY: number;
  leading: number;
  charSpacing: number;
  wordSpacing: number;
  hScale: number;
  rise: number;
  size: number;
  direction: number;
  font: FontLike | null;
}

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function multiply(a: Matrix, b: ArrayLike<number>): Matrix {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

const asMatrix = (value: ArrayLike<number>): Matrix => [
  value[0],
  value[1],
  value[2],
  value[3],
  value[4],
  value[5],
];

/**
 * @param ops pdf.js's `OPS` table.
 * @param getFont resolves the font name used by `setFont`; may return nothing for unknown fonts.
 * @param normalize the normalization pdf.js applies to text items (its `normalizeUnicode`).
 */
export function readDrawnChars(
  list: OperatorListLike,
  ops: Record<string, number>,
  getFont: (name: string) => FontLike | null | undefined,
  normalize: (text: string) => string,
): DrawnChar[] {
  const chars: DrawnChar[] = [];
  const stack: TextState[] = [];
  let state: TextState = {
    ctm: IDENTITY,
    textMatrix: IDENTITY,
    x: 0,
    y: 0,
    lineX: 0,
    lineY: 0,
    leading: 0,
    charSpacing: 0,
    wordSpacing: 0,
    hScale: 1,
    rise: 0,
    size: 0,
    direction: 1,
    font: null,
  };
  let inAnnotation = false;

  const save = () => stack.push({ ...state });
  const restore = () => {
    state = stack.pop() ?? state;
  };
  const moveText = (x: number, y: number) => {
    state.lineX += x;
    state.lineY += y;
    state.x = state.lineX;
    state.y = state.lineY;
  };
  const setFont = (name: string, size: number) => {
    state.font = getFont(name) ?? null;
    state.size = Math.abs(size);
    state.direction = size < 0 ? -1 : 1;
  };

  const showText = (glyphs: (GlyphLike | number)[]) => {
    const { font, size, direction } = state;
    // Vertical writing keeps pdf.js's own placement.
    if (!font || font.vertical || size === 0) return;
    const scale = size * (font.fontMatrix?.[0] ?? 0.001);
    const hScale = state.hScale * direction;
    const m = multiply(state.ctm, state.textMatrix);
    const baseline = state.y + state.rise;
    const at = (offset: number): [number, number] => {
      const along = state.x + offset * hScale;
      return [m[0] * along + m[2] * baseline + m[4], m[1] * along + m[3] * baseline + m[5]];
    };
    let advance = 0;
    for (const glyph of glyphs) {
      if (typeof glyph === 'number') {
        advance -= (glyph * size) / 1000;
        continue;
      }
      const spacing = (glyph.isSpace ? state.wordSpacing : 0) + state.charSpacing;
      const width = glyph.width * scale;
      // A ligature shares its width evenly between the letters it stands for.
      const letters = Array.from(normalize(glyph.unicode));
      letters.forEach((char, i) => {
        const [x, y] = at(advance + (width * i) / letters.length);
        const [endX, endY] = at(advance + (width * (i + 1)) / letters.length);
        chars.push({ char, x, y, endX, endY });
      });
      advance += width + spacing * direction;
    }
    state.x += advance * hScale;
  };

  for (let i = 0; i < list.fnArray.length; i++) {
    const fn = list.fnArray[i];
    // biome-ignore lint/suspicious/noExplicitAny: each operator has its own argument shape
    const args = list.argsArray[i] as any;
    if (fn === ops.beginAnnotation) inAnnotation = true;
    else if (fn === ops.endAnnotation) inAnnotation = false;
    else if (inAnnotation) continue;
    else if (fn === ops.save) save();
    else if (fn === ops.restore) restore();
    else if (fn === ops.transform) state.ctm = multiply(state.ctm, args);
    else if (fn === ops.paintFormXObjectBegin) {
      save();
      if (args?.[0]) state.ctm = multiply(state.ctm, args[0]);
    } else if (fn === ops.paintFormXObjectEnd) restore();
    else if (fn === ops.beginText) {
      state.textMatrix = IDENTITY;
      state.x = state.y = state.lineX = state.lineY = 0;
    } else if (fn === ops.setTextMatrix) {
      state.textMatrix = asMatrix(args[0]);
      state.x = state.y = state.lineX = state.lineY = 0;
    } else if (fn === ops.setCharSpacing) state.charSpacing = args[0];
    else if (fn === ops.setWordSpacing) state.wordSpacing = args[0];
    else if (fn === ops.setHScale) state.hScale = args[0] / 100;
    else if (fn === ops.setLeading) state.leading = -args[0];
    else if (fn === ops.setTextRise) state.rise = args[0];
    else if (fn === ops.setFont) setFont(args[0], args[1]);
    else if (fn === ops.setGState) {
      for (const [key, value] of args[0]) if (key === 'Font') setFont(value[0], value[1]);
    } else if (fn === ops.moveText) moveText(args[0], args[1]);
    else if (fn === ops.setLeadingMoveText) {
      state.leading = args[1];
      moveText(args[0], args[1]);
    } else if (fn === ops.nextLine) moveText(0, state.leading);
    else if (fn === ops.showText) showText(args[0]);
  }
  return chars;
}
