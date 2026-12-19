import type { VoiceInfo } from './voices';

/**
 * What the read-aloud player needs from a voice. Engines (the browser's speech synthesis, a
 * local neural model) implement this and nothing else; sentences, highlighting and following
 * are the player's business. An engine speaks one sentence at a time.
 */
export interface SpeechEngine {
  /**
   * Speaks `text` at `rate` (1 is normal). Resolves when it has been spoken, or was cut short by
   * `cancel`. Rejects if the voice fails, so the player stops instead of racing through the book.
   */
  speak(text: string, options: { rate: number }): Promise<void>;
  /** Stops what is being spoken now; its `speak` promise resolves. Safe to call when idle. */
  cancel(): void;
  /** Gets the voice ready (a downloaded voice has to be loaded into memory first). Called before the first sentence. */
  warm?(): Promise<void>;
  /** A hint of what will be spoken next, so a voice that takes time to prepare speech can do so ahead and leave no gap. */
  prefetch?(text: string, options: { rate: number }): void;
  /** Lets go of everything the voice holds (memory, workers) when it will not be used again soon. */
  dispose?(): void;
  /** The voices the reader can choose from. Absent for an engine with a single voice. */
  voices?(): VoiceInfo[];
  /** Uses the voice with this id from the next sentence on; null for the engine's own default. */
  setVoice?(id: string | null): void;
  /** Calls `listener` when the list of voices changes (browsers load theirs late). Returns a way to stop. */
  onVoicesChanged?(listener: () => void): () => void;
}

/** Roughly how long a person takes to say a character at normal speed. */
const MS_PER_CHAR = 60;

/**
 * A stand-in voice that makes no sound: it takes the time the sentence would take to read. The
 * player works end to end with it (highlighting, following, page turns) before any real voice exists.
 */
export function createTimedEngine(): SpeechEngine {
  let finish: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const settle = () => {
    clearTimeout(timer);
    const done = finish;
    finish = null;
    done?.();
  };
  return {
    speak(text, { rate }) {
      settle();
      return new Promise<void>((resolve) => {
        finish = resolve;
        timer = setTimeout(settle, Math.max(400, (text.length * MS_PER_CHAR) / rate));
      });
    },
    cancel: settle,
  };
}
