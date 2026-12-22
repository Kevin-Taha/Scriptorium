import type { SpeechEngine } from '../engine';
import { appBase, removeInstalled } from './assets';
import type { FromWorker, ToWorker } from './protocol';

interface Audio {
  samples: Float32Array;
  sampleRate: number;
}

type Request = ToWorker extends infer M ? (M extends { id: number } ? Omit<M, 'id'> : never) : never;

/** The worker that runs the voice, seen as promises. */
class Runtime {
  private readonly worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve(message: FromWorker): void; reject(error: Error): void }
  >();
  onBytes: ((bytes: number) => void) | null = null;

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === 'progress') return this.onBytes?.(data.bytes);
      const waiting = this.pending.get(data.id);
      this.pending.delete(data.id);
      if (data.type === 'error') waiting?.reject(new Error(data.message));
      else waiting?.resolve(data);
    };
    this.worker.onerror = (event) => this.fail(new Error(event.message || 'The voice stopped unexpectedly.'));
  }

  request(message: Request): Promise<FromWorker> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...message, id } as ToWorker);
    });
  }

  private fail(error: Error): void {
    for (const waiting of this.pending.values()) waiting.reject(error);
    this.pending.clear();
  }

  terminate(): void {
    this.worker.terminate();
    this.fail(new Error('The voice was stopped.'));
  }
}

/** Sentences kept ready: the one playing and the one after. */
const KEEP_AUDIO = 3;

/**
 * The natural voice (Kokoro, on the GPU). It only reads what has already been downloaded to this
 * device; downloading it is {@link installNaturalVoice}'s job. The worker starts on first use.
 */
export function createNaturalEngine(): SpeechEngine {
  let runtime: Runtime | null = null;
  let ready: Promise<void> | null = null;
  let context: AudioContext | null = null;
  let playing: { source: AudioBufferSourceNode; started: boolean } | null = null;
  let finishPlaying: (() => void) | null = null;
  /** Bumped by `cancel`, so a sentence still being prepared knows it is no longer wanted. */
  let ticket = 0;
  const audio = new Map<string, Promise<Audio>>();

  const load = (): Promise<void> => {
    if (ready) return ready;
    const mine = new Runtime();
    runtime = mine;
    ready = mine.request({ type: 'load', download: false, base: appBase() }).then(() => undefined);
    ready.catch(() => {
      mine.terminate();
      if (runtime === mine) {
        runtime = null;
        ready = null;
      }
    });
    return ready;
  };

  const prepare = (text: string, speed: number): Promise<Audio> => {
    const key = `${speed}|${text}`;
    let made = audio.get(key);
    if (!made) {
      made = load()
        .then(() => runtime?.request({ type: 'synthesize', text, speed }))
        .then((message) => {
          if (message?.type !== 'audio') throw new Error('The voice stopped unexpectedly.');
          return { samples: message.samples, sampleRate: message.sampleRate };
        });
      audio.set(key, made);
      made.catch(() => audio.delete(key));
      for (const old of [...audio.keys()].slice(0, Math.max(0, audio.size - KEEP_AUDIO))) audio.delete(old);
    }
    return made;
  };

  const stop = () => {
    const current = playing;
    playing = null;
    if (current?.started) current.source.stop();
    finishPlaying?.();
    finishPlaying = null;
  };

  const play = (sound: Audio, mine: number): Promise<void> =>
    new Promise<void>((resolve) => {
      context ??= new AudioContext();
      const buffer = context.createBuffer(1, sound.samples.length, sound.sampleRate);
      buffer.copyToChannel(sound.samples as Float32Array<ArrayBuffer>, 0);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      const current = { source, started: false };
      playing = current;
      finishPlaying = resolve;
      source.onended = () => {
        if (playing === current) playing = null;
        if (finishPlaying === resolve) finishPlaying = null;
        resolve();
      };
      void context.resume().then(() => {
        if (mine !== ticket) return resolve();
        current.started = true;
        source.start();
      });
    });

  return {
    async speak(text, { rate }) {
      stop();
      const mine = ++ticket;
      const sound = await prepare(text, rate);
      if (mine === ticket) await play(sound, mine);
    },
    cancel() {
      ticket++;
      stop();
    },
    warm: load,
    prefetch(text, { rate }) {
      void prepare(text, rate).catch(() => {});
    },
    dispose() {
      ticket++;
      stop();
      runtime?.terminate();
      runtime = null;
      ready = null;
      audio.clear();
      void context?.close();
      context = null;
    },
  };
}

export interface InstallResult {
  /** Time taken to make a sentence's audio divided by that audio's length: under 1 is faster than speech. */
  ratio: number;
}

/**
 * Downloads the voice to this device, loads it, and times a sentence. `onBytes` hears each chunk as
 * it arrives. Aborting stops the work and deletes everything it had put on the device.
 */
export async function installNaturalVoice(
  onBytes: (bytes: number) => void,
  signal?: AbortSignal,
): Promise<InstallResult> {
  const install = new Runtime();
  install.onBytes = onBytes;
  const abort = () => install.terminate();
  signal?.addEventListener('abort', abort);
  try {
    signal?.throwIfAborted();
    await install.request({ type: 'load', download: true, base: appBase() });
    const result = await install.request({ type: 'benchmark' });
    if (result.type !== 'benchmark') throw new Error('The speed check failed.');
    return { ratio: result.ratio };
  } catch (error) {
    // The worker is already stopped, so nothing more gets written while this clears up.
    if (signal?.aborted) await removeInstalled();
    throw error;
  } finally {
    signal?.removeEventListener('abort', abort);
    install.terminate();
  }
}
