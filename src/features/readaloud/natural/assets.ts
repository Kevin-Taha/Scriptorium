/**
 * Where the natural voice's files live and how they are kept on this device. Light on purpose:
 * nothing here pulls in the model runtime, so the rest of the app can ask "is it installed?" for free.
 */

export const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
export const VOICE_NAME = 'af_heart';
export const VOICE_URL = `https://huggingface.co/${MODEL_ID}/resolve/main/voices/${VOICE_NAME}.bin`;

/** About how much downloading the voice takes, in bytes: the model, its runtime and its phonemizer data. */
export const EXPECTED_BYTES = 370_000_000;

/** Holds the runtime and phonemizer files and the voice. The model is kept by Transformers.js in its own cache. */
export const FILES_CACHE = 'scriptorium-natural-voice-v1';

/** The runtime's loader script; a small file the service worker precaches so the voice works offline. */
export const RUNTIME_LOADER = 'ort-wasm-simd-threaded.jsep.mjs';
export const RUNTIME_BINARY = 'ort-wasm-simd-threaded.jsep.wasm';

/** The phonemizer's US English data, which the worker reads by name. */
export const PHONEMIZER_FILES = [
  'spacy-tokenizer.json',
  'tagger.json',
  'us_gold.json',
  'us_silver.json',
  'bart-us.json',
  'bart-us.bin',
] as const;

/** Where the build serves a file of the voice's runtime or phonemizer data from. */
export function voiceUrl(name: string): string {
  return new URL(`${import.meta.env.BASE_URL}voice/${name}`, appBase()).href;
}

// The worker's own address is inside `assets/`, so the page tells it where the app lives.
let base: string | undefined;
export const setAppBase = (value: string) => {
  base = value;
};
export const appBase = (): string => base ?? globalThis.document?.baseURI ?? 'http://localhost/';

export const phonemizerUrl = (name: string) => voiceUrl(`misaki/${name}`);

/** Whether this browser can run the voice at all: it needs WebGPU. */
export function naturalVoiceSupported(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

/** Whether this device has a graphics adapter WebGPU can use (some browsers expose WebGPU but have none). */
export async function hasGpuAdapter(): Promise<boolean> {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return Boolean(gpu && (await gpu.requestAdapter()));
  } catch {
    return false;
  }
}

/** Reads `url` from this device's copy, downloading and keeping it first only if `download` allows. */
export async function fetchKept(
  url: string,
  { download, onBytes }: { download: boolean; onBytes?: (bytes: number) => void },
): Promise<ArrayBuffer> {
  const cache = await caches.open(FILES_CACHE);
  const kept = await cache.match(url);
  if (kept) return kept.arrayBuffer();
  if (!download) throw new Error(`Not downloaded: ${url}`);

  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Could not download ${url} (${response.status})`);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
    onBytes?.(value.byteLength);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  // Stored as a plain response: a redirected one (the voice file) can't be put in a cache as it came.
  await cache.put(url, new Response(bytes));
  return bytes.buffer;
}

/**
 * The model is 325 MB, which the Cache API refuses in some browsers ("unexpected internal error"),
 * so it lives in the origin-private file system, which is meant for files this size.
 */
const MODEL_FILE = 'onnx/model.onnx';
const slot = (key: string) => encodeURIComponent(key);
const root = async () =>
  (await navigator.storage.getDirectory()).getDirectoryHandle('natural-voice', { create: true });
export const modelStore = {
  async has(key: string): Promise<boolean> {
    const dir = await root();
    for await (const name of dir.keys()) if (decodeURIComponent(name).endsWith(key)) return true;
    return false;
  },
  async get(key: string): Promise<Response | undefined> {
    try {
      const handle = await (await root()).getFileHandle(slot(key));
      return new Response(await handle.getFile());
    } catch {
      return undefined;
    }
  },
  async put(key: string, response: Response, report?: (data: object) => void): Promise<void> {
    const total = Number(response.headers.get('content-length')) || 0;
    const reader = response.body?.getReader();
    if (!reader) return;
    const handle = await (await root()).getFileHandle(slot(key), { create: true });
    const out = await handle.createWritable();
    try {
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        await out.write(value);
        loaded += value.byteLength;
        report?.({ progress: total ? (loaded / total) * 100 : 0, loaded, total });
      }
      await out.close();
    } catch (error) {
      await out.abort().catch(() => undefined);
      await (await root()).removeEntry(slot(key)).catch(() => undefined);
      throw error;
    }
  },
  async clear(): Promise<void> {
    const top = await navigator.storage.getDirectory();
    // A worker that has just been stopped can hold its file locked for a moment longer.
    for (let attempt = 0; attempt < 50; attempt++) {
      try {
        await top.removeEntry('natural-voice', { recursive: true });
        return;
      } catch (error) {
        if ((error as Error).name !== 'NoModificationAllowedError') return;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
  },
};

/** Whether the voice's files have been downloaded to this device. Cheap: it only looks. */
export async function isInstalled(): Promise<boolean> {
  try {
    const files = await caches.open(FILES_CACHE);
    if (!(await files.match(voiceUrl(RUNTIME_BINARY))) || !(await files.match(VOICE_URL))) return false;
    return await modelStore.has(MODEL_FILE);
  } catch {
    return false;
  }
}

/** Deletes everything the voice keeps on this device. */
export async function removeInstalled(): Promise<void> {
  await caches.delete(FILES_CACHE);
  await modelStore.clear();
}
