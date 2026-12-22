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
  setReadAloudVoice,
  setSpeechEngine,
  skipSentence,
  startReadAloud,
  stopReadAloud,
  toggleReadAloud,
  useReadAloudStore,
} from './readAloudStore';

const state = () => useReadAloudStore.getState();

const VOICES = [
  { id: 'david', name: 'Microsoft David - English (United States)', lang: 'en-US', local: true },
  {
    id: 'aria',
    name: 'Microsoft Aria Online (Natural) - English (United States)',
    lang: 'en-US',
    local: false,
  },
];

/** A voice with a choice of voices; `chosen` records what the player asked for. */
function voiceWithChoices() {
  const voice = fakeVoice();
  const chosen: (string | null)[] = [];
  let listener: (() => void) | null = null;
  const engine: SpeechEngine = {
    ...voice.engine,
    voices: () => VOICES,
    setVoice: (id) => void chosen.push(id),
    onVoicesChanged: (next) => {
      listener = next;
      return () => {
        listener = null;
      };
    },
  };
  return { ...voice, engine, chosen, listening: () => listener !== null };
}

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

/** Opens the reading (paused, as the toolbar button does) and presses play. */
async function startPlaying() {
  await startReadAloud();
  toggleReadAloud();
}

beforeEach(() => {
  localStorage.clear();
  stopReadAloud();
  useReadAloudStore.setState({ rate: 1 });
});

afterEach(() => {
  stopReadAloud();
  clearTextIndexes();
  useReaderStore.setState({ docId: null, doc: null, pdf: null, controller: null });
});

describe('read aloud playback', () => {
  it('opens paused and silent, with the first sentence marked, until play is pressed', async () => {
    openBook([['One. Two.']]);
    const voice = fakeVoice();
    setSpeechEngine(voice.engine);

    await startReadAloud();
    expect(state().status).toBe('paused');
    expect(state().reading?.sentence.text).toBe('One.');
    expect(voice.spoken).toEqual([]);

    toggleReadAloud();
    await vi.waitFor(() => expect(voice.texts()).toEqual(['One.']));
    expect(state().status).toBe('playing');
  });

  it('sends the voice spoken words and keeps the page text for the highlight', async () => {
    const voice = fakeVoice();
    setSpeechEngine(voice.engine);
    openBook([['The car does 12 km/h.']]);
    await startReadAloud();
    toggleReadAloud();
    await vi.waitFor(() => expect(voice.texts()).toEqual(['The car does 12 kilometers per hour.']));
    expect(state().reading?.sentence.text).toBe('The car does 12 km/h.');
  });

  it('closes again when the book has nothing to read', async () => {
    openBook([[]]);
    setSpeechEngine(fakeVoice().engine);
    await startReadAloud();
    expect(state().status).toBe('idle');
  });

  describe('voice and speed', () => {
    it('offers the voices, starting on one that runs on the device', async () => {
      openBook([['One.']]);
      const voice = voiceWithChoices();
      setSpeechEngine(voice.engine);
      await startReadAloud();
      expect(state().voiceId).toBe('david');
      expect(state().voices.map((v) => v.id)).toEqual(['aria', 'david']);
      expect(voice.chosen.at(-1)).toBe('david');
      expect(voice.listening()).toBe(true);
      stopReadAloud();
      expect(voice.listening()).toBe(false);
    });

    it('remembers the voice and speed chosen, for the next reading', async () => {
      openBook([['One.']]);
      const voice = voiceWithChoices();
      setSpeechEngine(voice.engine);
      await startReadAloud();
      setReadAloudVoice('david');
      setReadAloudRate(1.75);
      stopReadAloud();
      useReadAloudStore.setState({ rate: 1 });

      await startReadAloud();
      expect(state().voiceId).toBe('david');
      expect(state().rate).toBe(1.75);
      expect(voice.chosen.at(-1)).toBe('david');
    });

    it('says the sentence again in a new voice when playing', async () => {
      openBook([['One.']]);
      const voice = voiceWithChoices();
      setSpeechEngine(voice.engine);
      await startPlaying();
      await vi.waitFor(() => expect(voice.spoken).toHaveLength(1));
      setReadAloudVoice('david');
      await vi.waitFor(() => expect(voice.spoken).toHaveLength(2));
    });

    it('shows no voice choice when the engine has just one', async () => {
      openBook([['One.']]);
      setSpeechEngine(fakeVoice().engine);
      await startReadAloud();
      expect(state().voices).toEqual([]);
    });

    it('stops when the voice fails, instead of racing through the book', async () => {
      openBook([['One. Two. Three.']]);
      const engine: SpeechEngine = {
        speak: () => Promise.reject(new Error('synthesis-failed')),
        cancel() {},
      };
      setSpeechEngine(engine);
      await startPlaying();
      await vi.waitFor(() => expect(state().status).toBe('idle'));
    });
  });

  describe('clicking a line', () => {
    /** A page sheet 1000 × 1000 px at the origin; `clickAt` clicks it at fractions of its size. */
    function pageSheet(page: number) {
      const sheet = document.body.appendChild(document.createElement('div'));
      sheet.className = 'page-sheet';
      sheet.dataset.page = String(page);
      sheet.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 1000);
      return {
        sheet,
        clickAt: (x: number, y: number) =>
          sheet.dispatchEvent(
            new MouseEvent('click', { bubbles: true, clientX: x * 1000, clientY: y * 1000 }),
          ),
      };
    }

    it('jumps the reading to that line, and stays paused if it was paused', async () => {
      openBook([['One.', 'Two.', 'Three.']]);
      const voice = fakeVoice();
      setSpeechEngine(voice.engine);
      const { sheet, clickAt } = pageSheet(1);
      await startReadAloud();

      // The third line's baseline is at 560 of 792 points.
      clickAt(0.15, 1 - 560 / 792 - 0.005);
      await vi.waitFor(() => expect(state().reading?.sentence.text).toBe('Three.'));
      expect(state().status).toBe('paused');
      expect(voice.spoken).toEqual([]);
      sheet.remove();
    });

    it('speaks from that line when playing', async () => {
      openBook([['One.', 'Two.', 'Three.']]);
      const voice = fakeVoice();
      setSpeechEngine(voice.engine);
      const { sheet, clickAt } = pageSheet(1);
      await startPlaying();
      await vi.waitFor(() => expect(voice.texts()).toEqual(['One.']));

      clickAt(0.15, 1 - 586 / 792 - 0.005);
      await vi.waitFor(() => expect(voice.texts()).toEqual(['One.', 'Two.']));
      expect(state().status).toBe('playing');
      sheet.remove();
    });

    it('ignores clicks away from any text and clicks on buttons', async () => {
      openBook([['One.', 'Two.']]);
      setSpeechEngine(fakeVoice().engine);
      const { sheet, clickAt } = pageSheet(1);
      await startReadAloud();

      clickAt(0.5, 0.9);
      const button = sheet.appendChild(document.createElement('button'));
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 150, clientY: 250 }));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(state().reading?.sentence.text).toBe('One.');
      sheet.remove();
    });
  });

  it('reads sentence by sentence, across pages, and ends at the last one', async () => {
    openBook([['One. Two.'], [], ['Three.']]);
    const voice = fakeVoice();
    setSpeechEngine(voice.engine);

    await startPlaying();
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
    await startPlaying();
    await vi.waitFor(() => expect(voice.texts()).toEqual(['Next line.']));
  });

  it('pauses where it is and resumes the same sentence', async () => {
    openBook([['One. Two.']]);
    const voice = fakeVoice();
    setSpeechEngine(voice.engine);
    await startPlaying();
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
    await startPlaying();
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
    await startPlaying();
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

    await startPlaying();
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

  describe('a voice that takes time to start', () => {
    it('is warmed before the first sentence, and told what comes next', async () => {
      openBook([['One. Two.']]);
      const voice = fakeVoice();
      const warm = vi.fn(() => Promise.resolve());
      const prefetch = vi.fn();
      setSpeechEngine({ ...voice.engine, warm, prefetch });

      await startPlaying();
      await vi.waitFor(() => expect(voice.texts()).toEqual(['One.']));
      expect(warm).toHaveBeenCalledOnce();
      await vi.waitFor(() => expect(prefetch).toHaveBeenCalledWith('Two.', { rate: 1 }));
    });

    it('reads on with the browser voice and says so when it cannot start', async () => {
      openBook([['One.']]);
      const voice = fakeVoice();
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      setSpeechEngine({ ...voice.engine, warm: () => Promise.reject(new Error('no GPU')) });

      await startPlaying();
      await vi.waitFor(() => expect(voice.texts()).toEqual(['One.']));
      expect(state().notice).toMatch(/natural voice could not start/i);
      expect(state().loading).toBe(false);
      expect(JSON.parse(localStorage.getItem('scriptorium.readAloud') ?? '{}').engine).toBe('browser');
    });
  });
});
