/** Choosing among the voices an engine offers. Pure: it works on plain descriptions of voices. */

export interface VoiceInfo {
  /** Stable across sessions on this device; what is saved as the reader's choice. */
  id: string;
  name: string;
  /** BCP 47 tag, e.g. `en-US`. */
  lang: string;
  /** Runs on the device itself, so it works offline. */
  local: boolean;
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

/** The voice to use when the reader hasn't chosen: the best-sounding one for `lang`, or null for the engine's own default. */
export function pickDefaultVoice(voices: readonly VoiceInfo[], lang: string): string | null {
  const [best] = voicesFor(voices, lang);
  return best && NATURAL.test(best.name) ? best.id : null;
}

/** A name short enough for a menu: "Microsoft Aria Online (Natural) - English (United States)" becomes "Aria Online (Natural)". */
export function voiceLabel(voice: VoiceInfo): string {
  return voice.name
    .replace(/^(Microsoft|Google)\s+/i, '')
    .replace(/\s+-\s+[^-]*\([^)]*\)\s*$/, '')
    .trim();
}
