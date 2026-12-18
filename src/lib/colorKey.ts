import { type ColorKey, type ColorMeanings, MARK_ICONS, type MarkIcon, NOTE_COLORS } from './types';

/**
 * The colour key: what a reader means by each note colour. One key is shared by every book, and a
 * book can have its own instead. Keys sync and back up with annotations, newest edit winning.
 */

export const MEANING_NAME_MAX = 32;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isIcon = (v: unknown): v is MarkIcon => MARK_ICONS.includes(v as MarkIcon);

/** Defensive parse of a key from another device or a backup; unknown colours and icons are dropped. */
export function parseColorKey(value: unknown): ColorKey | undefined {
  if (!isObject(value) || typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt))
    return undefined;
  const source = isObject(value.meanings) ? value.meanings : {};
  const meanings: ColorMeanings = {};
  for (const color of NOTE_COLORS) {
    const entry = source[color];
    if (!isObject(entry)) continue;
    const icon = isIcon(entry.icon) ? entry.icon : undefined;
    const name = typeof entry.name === 'string' ? entry.name.slice(0, MEANING_NAME_MAX) : '';
    if (icon || name) meanings[color] = { ...(icon && { icon }), ...(name && { name }) };
  }
  return {
    meanings,
    updatedAt: value.updatedAt,
    ...(value.followsShared === true && { followsShared: true }),
  };
}

/** The more recently edited of two keys, with a deterministic tie-break so devices agree. */
export function newerColorKey(a: ColorKey | undefined, b: ColorKey | undefined): ColorKey | undefined {
  if (!a || !b) return a ?? b;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  return fingerprint(a) >= fingerprint(b) ? a : b;
}

/** Equal keys give equal strings, whatever order their properties were written in. */
export function fingerprint(key: ColorKey): string {
  return JSON.stringify([
    key.updatedAt,
    key.followsShared === true,
    NOTE_COLORS.map((color) => [key.meanings[color]?.icon ?? '', key.meanings[color]?.name ?? '']),
  ]);
}

/** The meanings in force for a book: its own key if it has one, else the shared key. */
export function effectiveMeanings(shared: ColorKey | undefined, book: ColorKey | undefined): ColorMeanings {
  if (book && !book.followsShared) return book.meanings;
  return shared?.meanings ?? {};
}
