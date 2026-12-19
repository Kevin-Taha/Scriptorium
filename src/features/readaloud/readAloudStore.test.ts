// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReadingLocation } from '@/lib/types';
import { useReaderStore, type ViewerController } from '../reader/readerStore';
import { buildPageText } from '../search/pageText';
import { clearTextIndexes, getTextIndex } from '../search/textIndex';
import type { SpeechEngine } from './engine';
import {
  followReadAloud,
  setReadAloudRate,
  setSpeechEngine,
  skipSentence,
  stopReadAloud,
  toggleReadAloud,
  useReadAloudStore,
} from './readAloudStore';

const state = () => useReadAloudStore.getState();

/** A voice the test speaks for: every `speak` waits until the test says it is done. */
function fakeVoice() {
  const spoken: { text: string; rate: number }[] = [];
  let finish: (() => void) | null = null;
  const engine: SpeechEngine = {
    speak(text, { rate }) {
      spoken.push({ text, rate });
      return new Promise<void>((resolve) => {
        finish = resolve;
      });
    },
    cancel() {
      const done = finish;
      finish = null;
      done?.();
    },
  };
  return { engine, spoken, texts: () => spoken.map((s) => s.text), done: () => engine.cancel() };
}

/** Opens a pretend book: one entry per page, each a list of body-text lines. */
function openBook(pages: string[][], at: ReadingLocation = { page: 1, offset: 0 }) {
  useReaderStore.setState({ docId: 'book', doc: { pageCount: pages.length } as never, pdf: null });
  const index = getTextIndex('book', pages.length);
  pages.forEach((lines, i) => {
    const items = lines.map((str, row) => ({
      str,
      transform: [10, 0, 0, 10, 72, 600 - row * 14],
      width: str.length * 5,
      height: 10,
      hasEOL: true,
    }));
    index.add(buildPageText(i + 1, items));
  });
  let current = at;
  const scrollTo = vi.fn((location: ReadingLocation) => {
    current = location;
  });
  const controller: ViewerController = {
    scrollTo,
    getLocation: () => current,
    getVisibleCenter: () => current,
    getPageSize: () => ({ width: 600, height: 1000 }),
  };
  useReaderStore.setState({ controller, location: at });
  return { scrollTo };
}

beforeEach(() => {
  stopReadAloud();
  useReadAloudStore.setState({ rate: 1 });
});

afterEach(() => {
  stopReadAloud();
  clearTextIndexes();
  useReaderStore.setState({ docId: null, doc: null, pdf: null, controller: null });
});

describe('read aloud playback', () => {
  it('reads sentence by sentence, across pages, and ends at the last one', async () => {
    openBook([['One. Two.'], [], ['Three.']]);
    const voice = fakeVoice();
    setSpeechEngine(voice.engine);

    toggleReadAloud();
    await vi.waitFor(() => expect(voice.texts()).toEqual(['One.']));
    expect(state().status).toBe('playing');
    expect(state().reading?.sentence.text).toBe('One.');

    voice.done();
    await vi.waitFor(() => expect(voice.texts()).toEqual(['One.', 'Two.']));
    voice.done();
    await vi.waitFor(() => expect(voice.texts()).toEqual(['One.', 'Two.', 'Three.']));
    expect(state().reading?.sentence.page).toBe(3);

    voice.done();
    await vi.waitFor(() => expect(state().status).toBe('idle'));
    expect(state().reading).toBeNull();
  });

  it('starts at the first sentence at or below the top of the viewport', async () => {
    openBook([['Above. Below.', 'Next line.']], { page: 1, offset: 0.26 });
    const voice = fakeVoice();
    setSpeechEngine(voice.engine);
    toggleReadAloud();
    await vi.waitFor(() => expect(voice.texts()).toEqual(['Next line.']));
  });

  it('pauses where it is and resumes the same sentence', async () => {
    openBook([['One. Two.']]);
    const voice = fakeVoice();
    setSpeechEngine(voice.engine);
    toggleReadAloud();
    await vi.waitFor(() => expect(voice.texts()).toEqual(['One.']));
    voice.done();
    await vi.waitFor(() => expect(voice.texts()).toEqual(['One.', 'Two.']));

    toggleReadAloud();
    expect(state().status).toBe('paused');
    expect(state().reading?.sentence.text).toBe('Two.');

    toggleReadAloud();
    await vi.waitFor(() => expect(voice.texts()).toEqual(['One.', 'Two.', 'Two.']));
    expect(state().status).toBe('playing');
  });

  it('skips forward and back, and stays paused when paused', async () => {
    openBook([['One. Two.'], ['Three.']]);
    const voice = fakeVoice();
    setSpeechEngine(voice.engine);
    toggleReadAloud();
    await vi.waitFor(() => expect(voice.texts()).toEqual(['One.']));

    await skipSentence(1);
    await vi.waitFor(() => expect(voice.texts().at(-1)).toBe('Two.'));
    await skipSentence(1);
    await vi.waitFor(() => expect(voice.texts().at(-1)).toBe('Three.'));
    await skipSentence(-1);
    await vi.waitFor(() => expect(voice.texts().at(-1)).toBe('Two.'));

    toggleReadAloud();
    const count = voice.spoken.length;
    await skipSentence(-1);
    expect(state().status).toBe('paused');
    expect(state().reading?.sentence.text).toBe('One.');
    expect(voice.spoken).toHaveLength(count);
  });

  it('says the current sentence again at a new speed', async () => {
    openBook([['One.']]);
    const voice = fakeVoice();
    setSpeechEngine(voice.engine);
    toggleReadAloud();
    await vi.waitFor(() => expect(voice.spoken).toHaveLength(1));
    setReadAloudRate(1.5);
    await vi.waitFor(() => expect(voice.spoken).toHaveLength(2));
    expect(voice.spoken[1]).toEqual({ text: 'One.', rate: 1.5 });
  });

  it('turns pages on its own, and stops following when the reader scrolls away until asked', async () => {
    const { scrollTo } = openBook([['One.'], ['Two.']]);
    const viewport = document.body.appendChild(document.createElement('div'));
    viewport.className = 'reader__viewport';
    const voice = fakeVoice();
    setSpeechEngine(voice.engine);

    toggleReadAloud();
    await vi.waitFor(() => expect(voice.texts()).toEqual(['One.']));
    viewport.dispatchEvent(new Event('wheel', { bubbles: true }));
    expect(state().following).toBe(false);

    voice.done();
    await vi.waitFor(() => expect(voice.texts()).toEqual(['One.', 'Two.']));
    expect(scrollTo.mock.calls.some(([location]) => location.page === 2)).toBe(false);

    followReadAloud();
    expect(state().following).toBe(true);
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }), { smooth: true });
    viewport.remove();
  });
});
