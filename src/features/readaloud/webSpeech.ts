import type { SpeechEngine } from './engine';
import type { VoiceInfo } from './voices';

/** The parts of `speechSynthesis` this engine uses, so tests can stand in for it. */
export interface SynthLike {
  speak(utterance: SpeechSynthesisUtterance): void;
  cancel(): void;
  getVoices(): SpeechSynthesisVoice[];
  addEventListener(type: 'voiceschanged', listener: () => void): void;
  removeEventListener(type: 'voiceschanged', listener: () => void): void;
}

/** How long to leave a cancelled voice alone before speaking again. */
const SETTLE_MS = 120;

/** Errors that only mean the speech was stopped on purpose. */
const STOPPED = new Set(['interrupted', 'canceled']);

/** Whether this browser can speak at all. */
export function webSpeechAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

/**
 * The browser's own speech (the Web Speech API): whatever voices the system and browser provide,
 * some of them neural ones such as Edge's "Natural" voices. Nothing is downloaded.
 */
export function createWebSpeechEngine(
  synth: SynthLike = window.speechSynthesis,
  makeUtterance: (text: string) => SpeechSynthesisUtterance = (text) => new SpeechSynthesisUtterance(text),
): SpeechEngine {
  let voiceId: string | null = null;
  /** Held while speaking: browsers may drop an utterance's events if nothing references it. */
  let current: SpeechSynthesisUtterance | null = null;
  let finish: ((error?: Error) => void) | null = null;
  /** Bumped by `cancel`, so a `speak` still waiting to begin knows it was cancelled. */
  let ticket = 0;
  let cancelledAt = Number.NEGATIVE_INFINITY;

  const find = (id: string | null) =>
    id === null ? undefined : synth.getVoices().find((v) => v.voiceURI === id);

  /** Stops what is being spoken, if anything: calling `synth.cancel` on an idle synth upsets some browsers. */
  const stop = () => {
    const done = finish;
    if (current) {
      cancelledAt = Date.now();
      synth.cancel();
    }
    done?.();
  };

  return {
    speak(text, { rate }) {
      stop();
      const mine = ++ticket;
      return new Promise<void>((resolve, reject) => {
        const begin = () => {
          if (mine !== ticket) return resolve();
          const utterance = makeUtterance(text);
          utterance.rate = rate;
          const voice = find(voiceId);
          if (voice) {
            utterance.voice = voice;
            utterance.lang = voice.lang;
          }
          const done = (error?: Error) => {
            // An utterance that was replaced or cancelled must not settle the one that replaced it.
            if (current !== utterance) return;
            current = null;
            finish = null;
            if (error) reject(error);
            else resolve();
          };
          utterance.onend = () => done();
          utterance.onerror = (event) => done(STOPPED.has(event.error) ? undefined : new Error(event.error));
          current = utterance;
          finish = done;
          synth.speak(utterance);
        };
        // Chromium-based browsers drop or hang an utterance spoken right after a cancel.
        const wait = cancelledAt + SETTLE_MS - Date.now();
        if (wait > 0) setTimeout(begin, wait);
        else begin();
      });
    },
    cancel() {
      ticket++;
      stop();
    },
    voices(): VoiceInfo[] {
      return synth.getVoices().map((v) => ({
        id: v.voiceURI,
        name: v.name,
        lang: v.lang,
        local: v.localService,
        isDefault: v.default,
      }));
    },
    setVoice(id) {
      voiceId = id;
    },
    onVoicesChanged(listener) {
      synth.addEventListener('voiceschanged', listener);
      return () => synth.removeEventListener('voiceschanged', listener);
    },
  };
}
