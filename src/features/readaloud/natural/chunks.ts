/**
 * Kokoro reads at most about 500 tokens at a time and silently drops the rest, which textbook
 * sentences can exceed. Long text is cut at clause boundaries into pieces the model can take.
 */
export const MAX_CHUNK_CHARS = 240;

export function splitForModel(text: string, max: number = MAX_CHUNK_CHARS): string[] {
  const pieces: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const head = rest.slice(0, max);
    // Prefer to break after a clause mark, then at a space; failing both, cut where the limit falls.
    let cut = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '), head.lastIndexOf(': ')) + 1;
    if (cut < max / 3) cut = head.lastIndexOf(' ');
    if (cut < max / 3) cut = max;
    pieces.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}
