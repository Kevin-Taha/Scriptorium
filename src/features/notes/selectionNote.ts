import type { HighlightPassage } from '@/lib/types';
import { highlightRectsFor, textLineRects } from './highlightRects';
import { useNotesStore } from './notesStore';

export const MAX_QUOTE_LENGTH = 600;
/** Highlights keep more of the passage than a note's quote does. */
export const MAX_HIGHLIGHT_TEXT_LENGTH = 2000;

/** Collapses whitespace and caps the length of text captured from the page. */
export function normalizeQuote(raw: string, maxLength = MAX_QUOTE_LENGTH): string {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

export interface PageSelection extends HighlightPassage {
  /** Vertical anchor as a fraction (0..1) of the page height: the middle of the first selected line. */
  y: number;
  quote: string;
  /** Viewport rectangle of the last selected line. */
  endRect: DOMRect;
  /** True when the selection spans more than one line of text. */
  multiline: boolean;
}

function sheetOf(node: Node | null): HTMLElement | null {
  const element = node instanceof Element ? node : (node?.parentElement ?? null);
  return element?.closest<HTMLElement>('.page-sheet') ?? null;
}

function readSheet(sheet: HTMLElement, range: Range, raw: string): PageSelection | null {
  const page = Number(sheet.dataset.page);
  const text = normalizeQuote(raw, MAX_HIGHLIGHT_TEXT_LENGTH);
  const sheetRect = sheet.getBoundingClientRect();
  if (!Number.isInteger(page) || !text || sheetRect.height <= 0) return null;

  const clientRects = Array.from(range.getClientRects());
  // Only text lines count: container-sized rects (e.g. pdf.js's end-of-content sentinel) are ignored.
  const lines = textLineRects(clientRects, sheetRect);
  const first = lines[0] ?? range.getBoundingClientRect();
  const last = lines.at(-1) ?? first;

  return {
    page,
    y: (first.top + first.height / 2 - sheetRect.top) / sheetRect.height,
    quote: normalizeQuote(text),
    text,
    rects: highlightRectsFor(clientRects, sheetRect),
    endRect: last,
    multiline: last.top - first.top > first.height / 2,
  };
}

/** Reads a PDF selection in document order, even when dragged backwards across a page break. */
export function readPageSelection(selection: Selection | null = window.getSelection()): PageSelection | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const start = sheetOf(range.startContainer);
  const end = sheetOf(range.endContainer);
  if (!start || !end) return null;
  if (start === end) return readSheet(start, range, selection.toString());

  // Clip to PDF text layers: the DOM between pages also contains overlays and margin notes.
  const root = range.commonAncestorContainer;
  if (!(root instanceof Element)) return null;
  const parts: PageSelection[] = [];
  for (const sheet of root.querySelectorAll<HTMLElement>('.page-sheet')) {
    const layer = sheet.querySelector('.textLayer');
    if (!layer || !range.intersectsNode(layer)) continue;
    const slice = range.cloneRange();
    if (!layer.contains(range.startContainer)) slice.setStart(layer, 0);
    if (!layer.contains(range.endContainer)) slice.setEnd(layer, layer.childNodes.length);
    // Unlike Selection.toString(), Range.toString() drops pdf.js line breaks.
    const content = slice.cloneContents();
    for (const br of content.querySelectorAll('br')) br.replaceWith(' ');
    const part = readSheet(sheet, slice, content.textContent ?? '');
    if (part) parts.push(part);
  }

  const [first, ...rest] = parts;
  if (!first || !rest.length) return first ?? null;
  const text = normalizeQuote(parts.map((part) => part.text).join(' '), MAX_HIGHLIGHT_TEXT_LENGTH);
  return {
    ...first,
    text,
    quote: normalizeQuote(text),
    continuations: rest.map(({ page, rects }) => ({ page, rects })),
    endRect: rest.at(-1)!.endRect,
    multiline: true,
  };
}

/**
 * Creates a note quoting the current page selection and clears the selection.
 * Returns false (creating nothing) when there is no usable selection, so the
 * `N` shortcut can fall back to a plain note.
 */
export function addNoteFromSelection(): boolean {
  const { docId, addNote } = useNotesStore.getState();
  if (!docId) return false;
  const selection = readPageSelection();
  if (!selection) return false;
  addNote({ page: selection.page, y: selection.y, quote: selection.quote });
  window.getSelection()?.removeAllRanges();
  return true;
}
