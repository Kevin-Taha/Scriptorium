import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWebSpeechEngine, type SynthLike } from './webSpeech';

type Fake = SpeechSynthesisUtterance & { text: string };

function fakeSynth(voices: Partial<SpeechSynthesisVoice>[] = []) {
  const spoken: Fake[] = [];
  const listeners = new Set<() => void>();
  const synth: SynthLike = {
    speak: (utterance) => void spoken.push(utterance as Fake),
    cancel: vi.fn(),
    getVoices: () => voices as SpeechSynthesisVoice[],
    addEventListener: (_type, listener) => void listeners.add(listener),
    removeEventListener: (_type, listener) => void listeners.delete(listener),
  };
  const engine = createWebSpeechEngine(synth, (text) => ({ text }) as Fake);
  const end = (at = spoken.length - 1) => spoken[at].onend?.(new Event('end') as never);
  const fail = (error: string, at = spoken.length - 1) =>
    spoken[at].onerror?.({ error } as SpeechSynthesisErrorEvent as never);
  return { engine, synth, spoken, listeners, end, fail };
}

afterEach(() => vi.useRealTimers());

describe('web speech engine', () => {
  it('speaks at the given rate and resolves when the utterance ends', async () => {
    const { engine, spoken, end } = fakeSynth();
    const done = vi.fn();
    const speaking = engine.speak('Hello there.', { rate: 1.5 }).then(done);
    expect(spoken).toHaveLength(1);
    expect(spoken[0].text).toBe('Hello there.');
    expect(spoken[0].rate).toBe(1.5);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    end();
    await speaking;
    expect(done).toHaveBeenCalled();
  });

  it('resolves when cancelled, and ignores the late end of the cancelled utterance', async () => {
    const { engine, synth, end, fail } = fakeSynth();
    const first = engine.speak('One.', { rate: 1 });
    engine.cancel();
    await first;
    expect(synth.cancel).toHaveBeenCalled();

    vi.useFakeTimers();
    const second = engine.speak('Two.', { rate: 1 });
    await vi.advanceTimersByTimeAsync(200);
    const settled = vi.fn();
    void second.then(settled);
    fail('interrupted', 0);
    end(0);
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    end(1);
    await second;
  });

  it('takes a stop reported as an error for a normal end, but rejects a real failure', async () => {
    const { engine, fail } = fakeSynth();
    const stopped = engine.speak('One.', { rate: 1 });
    fail('canceled');
    await expect(stopped).resolves.toBeUndefined();

    const broken = engine.speak('Two.', { rate: 1 });
    fail('synthesis-failed');
    await expect(broken).rejects.toThrow('synthesis-failed');
  });

  it('describes the voices and uses the chosen one', async () => {
    const voices = [
      { voiceURI: 'a', name: 'Aria', lang: 'en-US', localService: false },
      { voiceURI: 'b', name: 'Bruno', lang: 'it-IT', localService: true },
    ];
    const { engine, spoken } = fakeSynth(voices);
    expect(engine.voices?.()).toEqual([
      { id: 'a', name: 'Aria', lang: 'en-US', local: false },
      { id: 'b', name: 'Bruno', lang: 'it-IT', local: true },
    ]);

    vi.useFakeTimers();
    void engine.speak('Ciao.', { rate: 1 });
    expect(spoken[0].voice).toBeUndefined();
    engine.setVoice?.('b');
    void engine.speak('Ciao.', { rate: 1 });
    await vi.advanceTimersByTimeAsync(200);
    expect(spoken[1].voice).toBe(voices[1]);
    expect(spoken[1].lang).toBe('it-IT');
  });

  it('leaves an idle synth alone, and lets a cancelled one settle before speaking again', async () => {
    vi.useFakeTimers();
    const { engine, synth, spoken } = fakeSynth();
    engine.cancel();
    expect(synth.cancel).not.toHaveBeenCalled();

    void engine.speak('One.', { rate: 1 });
    engine.cancel();
    expect(synth.cancel).toHaveBeenCalledTimes(1);

    void engine.speak('Two.', { rate: 1 });
    expect(spoken).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(spoken).toHaveLength(2);
  });

  it('does not speak a sentence that was cancelled while it waited', async () => {
    vi.useFakeTimers();
    const { engine, spoken } = fakeSynth();
    void engine.speak('One.', { rate: 1 });
    engine.cancel();
    const waiting = engine.speak('Two.', { rate: 1 });
    engine.cancel();
    await vi.advanceTimersByTimeAsync(200);
    await waiting;
    expect(spoken.map((u) => u.text)).toEqual(['One.']);
  });

  it('tells listeners when the voices change, until they stop listening', () => {
    const { engine, listeners } = fakeSynth();
    const stop = engine.onVoicesChanged?.(() => {});
    expect(listeners.size).toBe(1);
    stop?.();
    expect(listeners.size).toBe(0);
  });
});
