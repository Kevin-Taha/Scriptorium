/**
 * What the read-aloud player needs from a voice. Engines (the browser's speech synthesis, a
 * local neural model) implement this and nothing else; sentences, highlighting and following
 * are the player's business. An engine speaks one sentence at a time.
 */
export interface SpeechEngine {
  /** Speaks `text` at `rate` (1 is normal). Resolves when it has been spoken, or was cut short by `cancel`. */
  speak(text: string, options: { rate: number }): Promise<void>;
  /** Stops what is being spoken now; its `speak` promise resolves. Safe to call when idle. */
  cancel(): void;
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
