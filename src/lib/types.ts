/**
 * Core domain types shared across features. Keep this file dependency-free so
 * it can be imported from anywhere (UI, storage, tests).
 */

/** Stable document identifier: the SHA-256 hash of the PDF's bytes. */
export type DocId = string;

/**
 * Where a book's bytes live. Imported books are copied into browser storage;
 * folder books are read from the linked library folder at `path` (relative,
 * `/`-separated) and never copied.
 */
export type BookSource = { kind: 'imported' } | { kind: 'folder'; path: string; missing?: boolean };

export interface LibraryDocument {
  id: DocId;
  title: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  addedAt: number;
  lastOpenedAt: number;
  /** Small JPEG data URL of the first page, used as the library cover. */
  coverDataUrl?: string;
  /** Absent on books imported before folder sync existed, which are `imported`. */
  source?: BookSource;
  /**
   * The top two levels of the book's outline, saved when the book is opened so the
   * library can name the chapter you're in without loading the PDF. Local only.
   */
  contents?: ContentsEntry[];
}

/** A resolved outline entry: `depth` 0 is a chapter, 1 a section within it. */
export interface ContentsEntry {
  title: string;
  page: number;
  depth: 0 | 1;
}

/**
 * A position within a document.
 * `page` is 1-based. `offset` is the fraction (0..1) of that page's height that
 * sits at the top edge of the viewport.
 */
export interface ReadingLocation {
  page: number;
  offset: number;
}

export type ZoomMode = 'fit-width' | 'fit-page' | 'custom';

export interface ZoomState {
  mode: ZoomMode;
  /** Effective scale; 1 renders one PDF point as one CSS pixel × 4/3 (i.e. 100%). */
  scale: number;
}

export interface ReadingState {
  docId: DocId;
  location: ReadingLocation;
  zoom: ZoomState;
  updatedAt: number;
  /** Device that saved this position; lets another device say where you left off. */
  deviceId?: string;
}

export interface Bookmark {
  id: string;
  docId: DocId;
  page: number;
  label: string;
  createdAt: number;
  /** Last edit (e.g. rename). Bookmarks saved before sync existed only have `createdAt`. */
  updatedAt?: number;
}

export const NOTE_COLORS = ['amber', 'sage', 'sky', 'rose', 'lavender'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

/** Icons a reader can give a color. Stored ids, so add to the list but never rename. */
export const MARK_ICONS = [
  'term',
  'important',
  'question',
  'idea',
  'example',
  'follow-up',
  'caution',
  'agree',
  'disagree',
  'quote',
  'formula',
  'code',
  'evidence',
  'person',
  'date',
  'connection',
  'goal',
  'memorize',
  'exam',
  'favorite',
] as const;
export type MarkIcon = (typeof MARK_ICONS)[number];

export interface ColorMeaning {
  icon?: MarkIcon;
  name?: string;
}

export type ColorMeanings = Partial<Record<NoteColor, ColorMeaning>>;

/** What the colors mean, either shared by all books or belonging to one. */
export interface ColorKey {
  meanings: ColorMeanings;
  /** A book's key only: the reader switched back to the shared key, keeping these for later. */
  followsShared?: boolean;
  updatedAt: number;
}

export type LibrarySort = 'recent' | 'title' | 'custom';

/** A reader's named group of books. A book is on one shelf at most. */
export interface Shelf {
  id: string;
  name: string;
  books: DocId[];
}

/** The reader's arrangement of the library; merged whole, the newest edit winning. */
export interface LibraryLayout {
  shelves: Shelf[];
  /** The order of books that aren't on a shelf. */
  unshelved: DocId[];
  /** Names the reader gave books, shown instead of the title found in the PDF. */
  titles?: Record<DocId, string>;
  /** Set once the reader has put books in an order of their own. */
  arranged?: boolean;
  updatedAt: number;
}

export interface MarginNote {
  id: string;
  docId: DocId;
  page: number;
  /** Anchor position as a fraction (0..1) of the page height. */
  y: number;
  text: string;
  /** Text excerpt the note was created from, if any. */
  quote?: string;
  color: NoteColor;
  /** The highlight this note was written for, if any. Deleting the highlight clears the link. */
  highlightId?: string;
  /** The saved figure's bounds on this page, if any. */
  figure?: PageRect;
  createdAt: number;
  updatedAt: number;
}

/** A rectangle as fractions (0..1) of the page box, so it survives every zoom level. */
export interface PageRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type HighlightRect = PageRect;

/** A passage starts on `page`, with rectangles relative to each page's own box. */
export interface HighlightPassage {
  page: number;
  rects: HighlightRect[];
  continuations?: { page: number; rects: HighlightRect[] }[];
  /** The highlighted passage, whitespace-normalized. */
  text: string;
}

/** Colored emphasis over a passage of text, drawn as one rectangle per line. */
export interface Highlight extends HighlightPassage {
  id: string;
  docId: DocId;
  color: NoteColor;
  createdAt: number;
  updatedAt: number;
}

export type AnnotationKind = 'note' | 'highlight' | 'bookmark';

/**
 * Record that an annotation was deleted. Kept so the deletion reaches other
 * devices instead of the annotation being resurrected from their copies.
 */
export interface Tombstone {
  id: string;
  kind: AnnotationKind;
  docId: DocId;
  deletedAt: number;
}

export type Theme = 'light' | 'sepia' | 'dark';

export interface AppSettings {
  theme: Theme;
  /** Invert page colors while the dark theme is active. */
  invertPagesInDark: boolean;
  /** A band that follows the pointer to keep your place on the line. */
  readingRuler: boolean;
  /** The map of the whole book along the reader's right edge. */
  bookMap: boolean;
  /** The chapter progress strip under the reader toolbar. */
  chapterProgress: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  invertPagesInDark: false,
  readingRuler: false,
  bookMap: true,
  chapterProgress: true,
};

export interface OutlineItem {
  title: string;
  /** Resolved destination, or null if the entry could not be resolved. */
  location: ReadingLocation | null;
  children: OutlineItem[];
}
