/** Choosing among the voices an engine offers. Pure: it works on plain descriptions of voices. */

export interface VoiceInfo {
  /** Stable across sessions on this device; what is saved as the reader's choice. */
  id: string;
  name: string;
  /** BCP 47 tag, e.g. `en-US`. */
  lang: string;
  /** Runs on the device itself, so it works offline. */
  local: boolean;
  /** The browser's own choice of voice. */
  isDefault?: boolean;
}

/** Words voice makers use for their better, neural-sounding voices. */
const NATURAL = /natural|neural|premium|enhanced|studio|wavenet/i;

function primary(lang: string): string {
  return lang.toLowerCase().split(/[-_]/)[0];
}

/** The voices in `lang` (just the language, so `en` matches `en-GB` too), or all of them if there are none. */
export function voicesFor(voices: readonly VoiceInfo[], lang: string): VoiceInfo[] {
  const wanted = primary(lang);
  const matching = voices.filter((voice) => primary(voice.lang) === wanted);
  return [...(matching.length > 0 ? matching : voices)].sort(
    (a, b) => score(b, lang) - score(a, lang) || a.name.localeCompare(b.name),
  );
}

function score(voice: VoiceInfo, lang: string): number {
  let points = 0;
  if (NATURAL.test(voice.name)) points += 4;
  if (voice.lang.toLowerCase().replace('_', '-') === lang.toLowerCase().replace('_', '-')) points += 2;
  if (voice.local) points += 1;
  return points;
}

/** Well-liked voices that ship with Windows, macOS and iOS, to choose over whatever sorts first. */
const FAMILIAR = /\b(david|zira|mark|samantha|alex|daniel|karen)\b/i;

/**
 * The voice to use when the reader hasn't chosen: the best one for `lang` that runs on this device.
 * Online voices send the text to their provider, so they are only ever used when picked by hand.
 * Null (the engine's own default) if the device has no voice of its own for the language.
 */
export function pickDefaultVoice(voices: readonly VoiceInfo[], lang: string): string | null {
  const rank = (voice: VoiceInfo) =>
    NATURAL.test(voice.name) ? 3 : voice.isDefault ? 2 : FAMILIAR.test(voice.name) ? 1 : 0;
  const own = voicesFor(voices, lang).filter((v) => v.local && primary(v.lang) === primary(lang));
  return own.sort((a, b) => rank(b) - rank(a))[0]?.id ?? null;
}

/** A name short enough for a menu: "Microsoft Aria Online (Natural) - English (United States)" becomes "Aria Online (Natural)". */
export function voiceLabel(voice: VoiceInfo): string {
  return voice.name
    .replace(/^(Microsoft|Google)\s+/i, '')
    .replace(/\s+-\s+[^-]*\([^)]*\)\s*$/, '')
    .trim();
}
