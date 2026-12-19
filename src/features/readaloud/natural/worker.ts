/// <reference lib="webworker" />
/**
 * Runs the Kokoro voice off the page's thread: loads the model on the GPU (WebGPU), turns text into
 * phonemes with misaki-js (no eSpeak, so nothing GPL), and returns raw audio.
 */
import { AutoTokenizer, env, StyleTextToSpeech2Model, Tensor } from '@huggingface/transformers';
import { createEnglishG2P } from 'misaki-js';
import {
  fetchKept,
  MODEL_ID,
  PHONEMIZER_FILES,
  phonemizerUrl,
  setAppBase,
  RUNTIME_BINARY,
  RUNTIME_LOADER,
  VOICE_URL,
  voiceUrl,
  modelStore,
} from './assets';
import { splitForModel } from './chunks';
import type { FromWorker, ToWorker } from './protocol';

const SAMPLE_RATE = 24_000;
/** A pause between the pieces of a long sentence, in seconds. */
const PIECE_GAP = 0.12;

interface Loaded {
  model: Awaited<ReturnType<typeof StyleTextToSpeech2Model.from_pretrained>>;
  tokenizer: Awaited<ReturnType<typeof AutoTokenizer.from_pretrained>>;
  phonemize: (text: string) => string;
  voice: Float32Array;
}

let loaded: Promise<Loaded> | null = null;

const send = (message: FromWorker, transfer: Transferable[] = []) => postMessage(message, transfer);

async function load(download: boolean): Promise<Loaded> {
  const onBytes = (bytes: number) => send({ type: 'progress', bytes });
  const keep = (url: string) => fetchKept(url, { download, onBytes });

  // The runtime's files come from this app, not a CDN; the big binary is read from the device's copy.
  env.allowLocalModels = false;
  // Transformers.js insists one source is on, so remote stays on and, without the opt-in, the
  // network is shut to it: a missing file then fails instead of quietly downloading 325 MB.
  env.allowRemoteModels = true;
  if (!download) {
    globalThis.fetch = () => Promise.reject(new Error('The natural voice is not downloaded.'));
  }
  // Transformers.js keeps what it downloads in our own store, not the browser cache (see modelStore).
  env.useBrowserCache = false;
  env.useCustomCache = true;
  env.customCache = {
    match: (key: string) => modelStore.get(key),
    put: (key: string, response: Response, report?: (data: object) => void) =>
      modelStore.put(key, response, report),
  };
  const onnx = env.backends.onnx.wasm;
  if (onnx) {
    onnx.wasmPaths = { mjs: voiceUrl(RUNTIME_LOADER), wasm: voiceUrl(RUNTIME_BINARY) };
    onnx.wasmBinary = new Uint8Array(await keep(voiceUrl(RUNTIME_BINARY))) as unknown as ArrayBuffer;
  }

  // Transformers.js reports whole-file progress per file; count each file's bytes once as they arrive.
  const seen = new Map<string, number>();
  const progress_callback = (event: { status: string; file?: string; loaded?: number }) => {
    if (event.status !== 'progress' || !event.file || event.loaded === undefined) return;
    onBytes(event.loaded - (seen.get(event.file) ?? 0));
    seen.set(event.file, event.loaded);
  };

  const files = new Map<string, ArrayBuffer>();
  await Promise.all(PHONEMIZER_FILES.map(async (name) => files.set(name, await keep(phonemizerUrl(name)))));
  const phonemize = await createEnglishG2P({
    json: async (name) => JSON.parse(new TextDecoder().decode(files.get(name))),
    binary: async (name) => files.get(name) as ArrayBuffer,
  })('us');

  const [model, tokenizer, voice] = await Promise.all([
    StyleTextToSpeech2Model.from_pretrained(MODEL_ID, {
      dtype: 'fp32',
      device: 'webgpu',
      progress_callback,
    }),
    AutoTokenizer.from_pretrained(MODEL_ID, { progress_callback }),
    keep(VOICE_URL).then((bytes) => new Float32Array(bytes)),
  ]);
  return { model, tokenizer, phonemize, voice };
}

/** One model-sized piece of text to audio. */
async function synthesizePiece(voice: Loaded, text: string, speed: number): Promise<Float32Array> {
  const { input_ids } = voice.tokenizer(voice.phonemize(text), { truncation: true });
  const length = (input_ids as { dims: number[] }).dims.at(-1) ?? 0;
  // The voice file holds one 256-number style per possible length; the one for this length is used.
  const offset = 256 * Math.min(Math.max(length - 2, 0), 509);
  const { waveform } = await voice.model({
    input_ids,
    style: new Tensor('float32', voice.voice.slice(offset, offset + 256), [1, 256]),
    speed: new Tensor('float32', [speed], [1]),
  });
  const samples = waveform.data as Float32Array;
  // Some model files (half precision) run but produce NaN; say so rather than play noise or silence.
  if (samples.length === 0 || samples.some((value) => Number.isNaN(value))) {
    throw new Error('The voice produced invalid audio on this device.');
  }
  return samples;
}

async function synthesize(voice: Loaded, text: string, speed: number): Promise<Float32Array> {
  const pieces: Float32Array[] = [];
  for (const piece of splitForModel(text)) pieces.push(await synthesizePiece(voice, piece, speed));
  if (pieces.length === 1) return pieces[0];
  const gap = Math.round((PIECE_GAP / speed) * SAMPLE_RATE);
  const out = new Float32Array(
    pieces.reduce((sum, piece) => sum + piece.length, 0) + gap * (pieces.length - 1),
  );
  let at = 0;
  for (const piece of pieces) {
    out.set(piece, at);
    at += piece.length + gap;
  }
  return out;
}

const SAMPLE_SENTENCE = 'The initial acceleration describes a useful quantity in the experiment.';

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  try {
    if (data.type === 'load') {
      setAppBase(data.base);
      loaded = load(data.download);
      loaded.catch(() => {
        loaded = null;
      });
      await loaded;
      send({ type: 'loaded', id: data.id });
    } else if (data.type === 'synthesize') {
      if (!loaded) throw new Error('The voice is not loaded.');
      const samples = await synthesize(await loaded, data.text, data.speed);
      send({ type: 'audio', id: data.id, samples, sampleRate: SAMPLE_RATE }, [samples.buffer]);
    } else if (data.type === 'benchmark') {
      if (!loaded) throw new Error('The voice is not loaded.');
      const voice = await loaded;
      // The first run compiles the GPU programs, so it is not what reading will cost.
      await synthesize(voice, SAMPLE_SENTENCE, 1);
      const start = performance.now();
      const samples = await synthesize(voice, SAMPLE_SENTENCE, 1);
      const seconds = (performance.now() - start) / 1000;
      send({ type: 'benchmark', id: data.id, ratio: seconds / (samples.length / SAMPLE_RATE) });
    }
  } catch (error) {
    send({ type: 'error', id: data.id, message: error instanceof Error ? error.message : String(error) });
  }
};
