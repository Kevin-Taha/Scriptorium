import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FromWorker, ToWorker } from './protocol';

/** A stand-in voice worker: answers each request the way the real one would, on the next tick. */
class FakeWorker {
  static instances: FakeWorker[] = [];
  static failLoad = false;
  onmessage: ((event: MessageEvent<FromWorker>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  received: ToWorker[] = [];
  terminated = false;

  constructor() {
    FakeWorker.instances.push(this);
  }

  postMessage(message: ToWorker) {
    this.received.push(message);
    queueMicrotask(() => {
      if (this.terminated) return;
      const reply = (data: FromWorker) => this.onmessage?.({ data } as MessageEvent<FromWorker>);
      if (message.type === 'load') {
        if (FakeWorker.failLoad) reply({ type: 'error', id: message.id, message: 'no voice' });
        else reply({ type: 'loaded', id: message.id });
      } else if (message.type === 'synthesize') {
        reply({ type: 'audio', id: message.id, samples: new Float32Array(240), sampleRate: 24000 });
      } else {
        reply({ type: 'benchmark', id: message.id, ratio: 0.1 });
      }
    });
  }

  terminate() {
    this.terminated = true;
  }
}

let started: { stopped: boolean }[] = [];

class FakeAudioContext {
  destination = {};
  createBuffer(_channels: number, length: number) {
    return { length, copyToChannel() {} };
  }
  createBufferSource() {
    const state = { stopped: false };
    const source = {
      buffer: null as unknown,
      onended: null as (() => void) | null,
      connect() {},
      start: () => {
        started.push(state);
        queueMicrotask(() => source.onended?.());
      },
      stop: () => {
        state.stopped = true;
        source.onended?.();
      },
    };
    return source;
  }
  resume = () => Promise.resolve();
  close = () => Promise.resolve();
}

beforeEach(() => {
  FakeWorker.instances = [];
  FakeWorker.failLoad = false;
  started = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('AudioContext', FakeAudioContext);
});
afterEach(() => vi.unstubAllGlobals());

async function create() {
  const { createNaturalEngine } = await import('./naturalEngine');
  return createNaturalEngine();
}

describe('natural engine', () => {
  it('starts its worker only when first used, and never asks it to download', async () => {
    const engine = await create();
    expect(FakeWorker.instances).toHaveLength(0);
    await engine.speak('Hello there.', { rate: 1 });
    expect(FakeWorker.instances).toHaveLength(1);
    expect(FakeWorker.instances[0].received[0]).toMatchObject({ type: 'load', download: false });
    expect(started).toHaveLength(1);
  });

  it('asks for each sentence once, whether it was prefetched or spoken', async () => {
    const engine = await create();
    engine.prefetch?.('Next sentence.', { rate: 1 });
    await engine.speak('Next sentence.', { rate: 1 });
    const synth = FakeWorker.instances[0].received.filter((m) => m.type === 'synthesize');
    expect(synth).toHaveLength(1);
  });

  it('does not play a sentence that was cancelled while it was being made', async () => {
    const engine = await create();
    const spoken = engine.speak('Hello there.', { rate: 1 });
    engine.cancel();
    await spoken;
    expect(started).toHaveLength(0);
  });

  it('rejects when the voice cannot load, and tries a fresh worker next time', async () => {
    const engine = await create();
    FakeWorker.failLoad = true;
    await expect(engine.warm?.()).rejects.toThrow('no voice');
    expect(FakeWorker.instances[0].terminated).toBe(true);
    FakeWorker.failLoad = false;
    await engine.warm?.();
    expect(FakeWorker.instances).toHaveLength(2);
  });

  it('shuts its worker down when disposed', async () => {
    const engine = await create();
    await engine.warm?.();
    engine.dispose?.();
    expect(FakeWorker.instances[0].terminated).toBe(true);
  });
});

describe('installNaturalVoice', () => {
  it('deletes what was downloaded when cancelled', async () => {
    const deleted = vi.fn(async () => true);
    const removeEntry = vi.fn(async () => {});
    vi.stubGlobal('caches', { delete: deleted });
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => ({ removeEntry }) } });
    const { installNaturalVoice } = await import('./naturalEngine');
    const cancel = new AbortController();
    const install = installNaturalVoice(() => {}, cancel.signal);
    cancel.abort();
    await expect(install).rejects.toThrow();
    expect(deleted).toHaveBeenCalledWith('scriptorium-natural-voice-v1');
    expect(removeEntry).toHaveBeenCalledWith('natural-voice', { recursive: true });
  });

  it('keeps trying while the stopped worker still holds a file', async () => {
    const locked = new DOMException('locked', 'NoModificationAllowedError');
    const removeEntry = vi.fn(async () => {}).mockRejectedValueOnce(locked);
    vi.stubGlobal('navigator', { storage: { getDirectory: async () => ({ removeEntry }) } });
    const { modelStore } = await import('./assets');
    await modelStore.clear();
    expect(removeEntry).toHaveBeenCalledTimes(2);
  });

  it('downloads, times a sentence, and releases the worker', async () => {
    const { installNaturalVoice } = await import('./naturalEngine');
    const result = await installNaturalVoice(() => {});
    expect(result.ratio).toBe(0.1);
    expect(FakeWorker.instances[0].received[0]).toMatchObject({ type: 'load', download: true });
    expect(FakeWorker.instances[0].terminated).toBe(true);
  });
});
