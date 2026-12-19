/** Messages between the page and the worker that runs the natural voice. */

export type ToWorker =
  /** `download` allows fetching what is missing (the opt-in); otherwise only what is already on the device is used. */
  | { type: 'load'; id: number; download: boolean; base: string }
  | { type: 'synthesize'; id: number; text: string; speed: number }
  /** Times a short sentence, as a check that this device can keep up. */
  | { type: 'benchmark'; id: number };

export type FromWorker =
  | { type: 'progress'; bytes: number }
  | { type: 'loaded'; id: number }
  | { type: 'audio'; id: number; samples: Float32Array; sampleRate: number }
  | { type: 'benchmark'; id: number; ratio: number }
  | { type: 'error'; id: number; message: string };
