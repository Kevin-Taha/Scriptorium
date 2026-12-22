import { create } from 'zustand';
import { clamp } from '@/lib/util';
import { useReaderStore } from '../reader/readerStore';
import type { PageText } from '../search/pageText';
import { extractPage, getTextIndex } from '../search/textIndex';
import { readPageSelection } from '../notes/selectionNote';
import { createTimedEngine, type SpeechEngine } from './engine';
import { isInstalled, naturalVoiceSupported, removeInstalled } from './natural/assets';
import { NEIGHBOR_PAGES } from './pageLines';
import { loadPrefs, savePrefs } from './prefs';
import { type Sentence, sentenceAt, splitSentences } from './sentences';
import { normalizeForSpeech } from './speechText';
import { pickDefaultVoice, type VoiceInfo, voicesFor } from './voices';
import { createWebSpeechEngine, webSpeechAvailable } from './webSpeech';

export const RATES = [0.8, 1, 1.25, 1.5, 1.75, 2] as const;

export type ReadAloudStatus = 'idle' | 'playing' | 'paused';

/** The sentence being read, with the page text its highlight is drawn from. */
export interface Reading {
  sentence: Sentence;
  pageText: PageText;
}

export interface ReadAloudState {
  status: ReadAloudStatus;
  rate: number;
  /** The view moves with the reading; false once the reader scrolls away, until they ask to follow again. */
  following: boolean;
  reading: Reading | null;
  /** The voices to choose from, best first; empty when the engine has just the one. */
  voices: VoiceInfo[];
  /** The voice in use; null is the engine's own default. */
  voiceId: string | null;
  /** Which kind of voice is reading: the browser's own, or the downloaded natural one. */
  voiceKind: 'browser' | 'natural';
  /** This browser could run the natural voice (it has WebGPU). */
  naturalSupported: boolean;
  /** The natural voice has been downloaded to this device. */
  naturalInstalled: boolean;
  /** The voice is being made ready for the first sentence. */
  loading: boolean;
  /** Something the reader should know, such as why the natural voice was set aside. */
  notice: string | null;
}

const IDLE: ReadAloudState = {
  status: 'idle',
  rate: 1,
  following: true,
  reading: null,
  voices: [],
  voiceId: null,
  voiceKind: 'browser',
  naturalSupported: false,
  naturalInstalled: false,
  loading: false,
  notice: null,
};

export const useReadAloudStore = create<ReadAloudState>()(() => IDLE);

/** A sentence's place: its page and its index among that page's sentences. */
interface Cursor {
  page: number;
  index: number;
}

interface PageSentences {
  pageText: PageText;
  sentences: Sentence[];
}

/** The voice reading now. Created when a reading first opens, so a book never read aloud pays nothing. */
let engine: SpeechEngine | null = null;
let browserEngine: SpeechEngine | null = null;
/** The downloaded voice; only exists while it is the one in use. */
let naturalEngine: SpeechEngine | null = null;
let stopWatchingVoices: (() => void) | null = null;
/** Bumped to abandon the playback loop that is running, whatever it is waiting on. */
let run = 0;
let cursor: Cursor | null = null;
let pages = new Map<number, Promise<PageSentences>>();
let pagesDoc: string | null = null;

/** Chooses the browser-kind voice that reads from now on. Takes effect from the next sentence. */
/** Set when a voice was supplied from outside (tests), which keeps the natural voice out of the picture. */
let supplied = false;

export function setSpeechEngine(next: SpeechEngine): void {
  supplied = true;
  browserEngine = next;
  engine = next;
}

const activeEngine = (): SpeechEngine => engine ?? selectBrowser();

/** Uses the browser's voices where it has them; otherwise a silent timer, so the reading still shows its pace. */
function selectBrowser(): SpeechEngine {
  naturalEngine?.dispose?.();
  naturalEngine = null;
  browserEngine ??= webSpeechAvailable() ? createWebSpeechEngine() : createTimedEngine();
  const current = browserEngine;
  engine = current;
  useReadAloudStore.setState({ voiceKind: 'browser' });
  const refresh = () => {
    const all = current.voices?.() ?? [];
    const lang = navigator.language || 'en-US';
    const saved = loadPrefs().voiceId;
    const voiceId = saved && all.some((voice) => voice.id === saved) ? saved : pickDefaultVoice(all, lang);
    const voices = voicesFor(all, lang);
    const chosen = all.find((voice) => voice.id === voiceId);
    if (chosen && !voices.includes(chosen)) voices.push(chosen);
    current.setVoice?.(voiceId);
    useReadAloudStore.setState({ voices, voiceId });
  };
  refresh();
  stopWatchingVoices?.();
  stopWatchingVoices = current.onVoicesChanged?.(refresh) ?? null;
  return current;
}

/** Uses the downloaded natural voice. Its code is only fetched here, so it costs nothing before this. */
async function selectNatural(): Promise<SpeechEngine> {
  const { createNaturalEngine } = await import('./natural/naturalEngine');
  engine?.cancel();
  naturalEngine ??= createNaturalEngine();
  engine = naturalEngine;
  // The browser's voices stay listed, so switching back is one choice away.
  useReadAloudStore.setState({ voiceKind: 'natural' });
  return naturalEngine;
}

/** Brings the engine, its voices and the reader's saved choices up to date for a reading. */
async function prepareEngine(): Promise<void> {
  const prefs = loadPrefs();
  const supported = !supplied && naturalVoiceSupported();
  const installed = supported && (await isInstalled());
  useReadAloudStore.setState({
    rate: prefs.rate ?? 1,
    naturalSupported: supported,
    naturalInstalled: installed,
    notice: null,
  });
  selectBrowser();
  if (installed && prefs.engine === 'natural') await selectNatural();
}

/** The natural voice could not run: carry on with the browser's, and say why. */
function fallBackToBrowser(notice: string): void {
  savePrefs({ engine: 'browser' });
  selectBrowser();
  useReadAloudStore.setState({ notice });
}

/** Switches to the natural voice (once downloaded); a reading in progress carries on in it. */
export async function chooseNaturalVoice(): Promise<void> {
  if (!useReadAloudStore.getState().naturalInstalled) return;
  savePrefs({ engine: 'natural' });
  await selectNatural();
  useReadAloudStore.setState({ notice: null });
  if (useReadAloudStore.getState().status === 'playing' && cursor) void play(cursor);
}

/** Called when the dialog has finished downloading the voice; using it is the reader's next choice. */
export function naturalVoiceDownloaded(): void {
  useReadAloudStore.setState({ naturalInstalled: true });
}

/** Deletes the downloaded voice and goes back to the browser's. */
export async function removeNaturalVoice(): Promise<void> {
  if (useReadAloudStore.getState().voiceKind === 'natural') {
    savePrefs({ engine: 'browser' });
    selectBrowser();
  }
  await removeInstalled();
  useReadAloudStore.setState({ naturalInstalled: false });
}

// ------------------------------------------------------------------ sentences

function bookSize(): { docId: string; total: number } | null {
  const { docId, pdf, doc } = useReaderStore.getState();
  const total = pdf?.numPages ?? doc?.pageCount ?? 0;
  return docId && total > 0 ? { docId, total } : null;
}

/** The sentences of a page, extracting its text if the search index hasn't reached it yet. */
function loadPage(page: number): Promise<PageSentences> {
  const book = bookSize();
  if (!book) return Promise.reject(new Error('No book is open'));
  if (pagesDoc !== book.docId) {
    pages = new Map();
    pagesDoc = book.docId;
  }
  let loaded = pages.get(page);
  if (!loaded) {
    loaded = (async () => {
      const index = getTextIndex(book.docId, book.total);
      // Taken now: another book may be open by the time the neighboring pages are read.
      const { pdf } = useReaderStore.getState();
      const textOf = async (number: number): Promise<PageText> => {
        const known = index.page(number);
        if (known) return known;
        if (!pdf) throw new Error('The book is not loaded');
        const extracted = await extractPage(pdf, number);
        index.add(extracted);
        return extracted;
      };
      const pageText = await textOf(page);
      // The pages around show which lines are running headers. One that can't be read is left out.
      const first = Math.max(1, page - NEIGHBOR_PAGES);
      const last = Math.min(book.total, page + NEIGHBOR_PAGES);
      const around = await Promise.all(
        Array.from({ length: last - first + 1 }, (_, i) => textOf(first + i).catch(() => null)),
      );
      return {
        pageText,
        sentences: splitSentences(
          pageText,
          around.filter((other) => other !== null),
        ),
      };
    })();
    pages.set(page, loaded);
    // A failed page is retried next time rather than cached.
    loaded.catch(() => pages.delete(page));
  }
  return loaded;
}

/** The sentence `step` away from `from` (1 or -1), skipping pages with nothing to read; null past either end. */
async function move(from: Cursor, step: 1 | -1): Promise<Cursor | null> {
  const book = bookSize();
  if (!book) return null;
  let { page, index } = from;
  index += step;
  for (;;) {
    if (page < 1 || page > book.total) return null;
    const { sentences } = await loadPage(page);
    if (index >= 0 && index < sentences.length) return { page, index };
    page += step;
    if (step === 1) index = 0;
    else {
      if (page < 1) return null;
      index = (await loadPage(page)).sentences.length - 1;
    }
  }
}

/** The first sentence at or below the top of the viewport. */
async function firstVisible(): Promise<Cursor | null> {
  const { controller, location } = useReaderStore.getState();
  const at = controller?.getLocation() ?? location;
  const { sentences } = await loadPage(at.page);
  const index = sentences.findIndex((sentence) => sentence.y >= at.offset - 0.02);
  return index >= 0 ? { page: at.page, index } : move({ page: at.page, index: sentences.length - 1 }, 1);
}

/** The sentence at a point on a page (fractions of the page), or null if the point is not near any text. */
async function sentenceAtPoint(page: number, x: number, y: number): Promise<Cursor | null> {
  const { pageText, sentences } = await loadPage(page);
  const index = sentenceAt(pageText, sentences, x, y);
  return index >= 0 ? { page, index } : null;
}

/** The sentence where the start of the current text selection lies, if there is a selection. */
async function atSelection(): Promise<Cursor | null> {
  const selection = readPageSelection();
  const first = selection?.rects[0];
  if (!selection || !first) return null;
  return sentenceAtPoint(selection.page, first.x + 0.002, first.y + first.h / 2);
}

// ------------------------------------------------------------------ following

/** Fraction of a page kept above the sentence when the view scrolls to it. */
const LEAD = 0.1;

function follow({ sentence }: Reading): void {
  if (!useReadAloudStore.getState().following) return;
  const { controller } = useReaderStore.getState();
  if (!controller) return;
  const top = controller.getLocation();
  const height = controller.getPageSize(sentence.page)?.height;
  const viewport = document.querySelector<HTMLElement>('.reader__viewport')?.clientHeight;
  // Without sizes to judge by, keep the sentence's page at the top.
  const visible = height && viewport ? viewport / height : 0;
  const inView =
    top.page === sentence.page && sentence.y >= top.offset && sentence.y <= top.offset + visible * 0.75;
  if (inView) return;
  controller.scrollTo({ page: sentence.page, offset: clamp(sentence.y - LEAD, 0, 1) }, { smooth: true });
}

/** What the reader does on the pages while a reading is open: scrolling away, or clicking a line to jump to it. */
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);
let detach: (() => void) | null = null;

function watchPages(): void {
  if (detach) return;
  const away = (event: Event) => {
    const target = event.target as Element | null;
    const onPages = target?.closest?.('.reader__viewport');
    if (!onPages) return;
    if (event instanceof KeyboardEvent && !SCROLL_KEYS.has(event.key)) return;
    if (useReadAloudStore.getState().following) useReadAloudStore.setState({ following: false });
  };
  // A click on a line (not a drag that selected text, nor a link or button) moves the reading there.
  const jump = (event: MouseEvent) => {
    const target = event.target as Element | null;
    const sheet = target?.closest<HTMLElement>('.page-sheet');
    if (!sheet || !window.getSelection()?.isCollapsed) return;
    if (target?.closest('a, button, input, textarea, select, [contenteditable]')) return;
    const box = sheet.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return;
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    void jumpTo(Number(sheet.dataset.page), x, y);
  };
  const events = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const;
  for (const name of events) document.addEventListener(name, away, { capture: true, passive: true });
  document.addEventListener('click', jump);
  detach = () => {
    for (const name of events) document.removeEventListener(name, away, { capture: true });
    document.removeEventListener('click', jump);
    detach = null;
  };
}

// ------------------------------------------------------------------ playback

async function show(at: Cursor): Promise<Reading> {
  const { pageText, sentences } = await loadPage(at.page);
  const reading = { sentence: sentences[at.index], pageText };
  cursor = at;
  useReadAloudStore.setState({ reading });
  return reading;
}

/** Gets a voice that takes time to start (the natural one) ready, falling back to the browser's if it can't. */
async function warmEngine(mine: number): Promise<void> {
  const current = activeEngine();
  if (!current.warm) return;
  useReadAloudStore.setState({ loading: true });
  try {
    await current.warm();
  } catch (error) {
    console.warn('The natural voice could not start:', error);
    if (mine === run) {
      fallBackToBrowser('The natural voice could not start on this device, so the browser voice is reading.');
    }
  } finally {
    if (mine === run) useReadAloudStore.setState({ loading: false });
  }
}

/** Tells the voice what comes next, so it can have it ready before this sentence ends. */
async function prefetchNext(at: Cursor, mine: number): Promise<void> {
  try {
    const next = await move(at, 1);
    if (!next || mine !== run) return;
    const { sentences } = await loadPage(next.page);
    const { rate } = useReadAloudStore.getState();
    activeEngine().prefetch?.(normalizeForSpeech(sentences[next.index].text), { rate });
  } catch {
    // A hint only: the next sentence will be prepared when its turn comes.
  }
}

/** Reads from `from` (default: where the reader is) to the end of the book, one sentence at a time. */
async function play(from: Cursor | null): Promise<void> {
  const mine = ++run;
  engine?.cancel();
  watchPages();
  try {
    let at = from ?? (await atSelection()) ?? (await firstVisible());
    await warmEngine(mine);
    while (at && mine === run) {
      const reading = await show(at);
      if (mine !== run) return;
      useReadAloudStore.setState({ status: 'playing' });
      follow(reading);
      const { rate } = useReadAloudStore.getState();
      const speaking = activeEngine().speak(normalizeForSpeech(reading.sentence.text), { rate });
      void prefetchNext(at, mine);
      await speaking;
      if (mine !== run) return;
      at = await move(at, 1);
    }
    if (mine === run) stopReadAloud();
  } catch {
    // The page text could not be read (the book closed, or extraction failed): end quietly.
    if (mine === run) stopReadAloud();
  }
}

/**
 * Opens a reading without speaking: the player appears, paused, with the first sentence marked,
 * so nothing is heard until the reader presses play. It begins at the selected text if there is
 * any, otherwise at the top of the view.
 */
export async function startReadAloud(): Promise<void> {
  if (useReadAloudStore.getState().status !== 'idle') return;
  const mine = ++run;
  useReadAloudStore.setState({ status: 'paused', following: true });
  watchPages();
  try {
    await prepareEngine();
    if (mine !== run) return;
    const at = (await atSelection()) ?? (await firstVisible());
    if (mine !== run) return;
    if (!at) stopReadAloud();
    else follow(await show(at));
  } catch {
    if (mine === run) stopReadAloud();
  }
}

/** Pauses when playing, plays from the marked sentence when paused. */
export function toggleReadAloud(): void {
  const { status } = useReadAloudStore.getState();
  if (status === 'idle') void startReadAloud();
  else if (status === 'playing') pauseReadAloud();
  else {
    useReadAloudStore.setState({ following: true });
    void play(cursor);
  }
}

export function pauseReadAloud(): void {
  if (useReadAloudStore.getState().status !== 'playing') return;
  run++;
  engine?.cancel();
  useReadAloudStore.setState({ status: 'paused' });
}

export function stopReadAloud(): void {
  run++;
  engine?.cancel();
  detach?.();
  stopWatchingVoices?.();
  stopWatchingVoices = null;
  if (naturalEngine) {
    naturalEngine.dispose?.();
    naturalEngine = null;
    engine = null;
  }
  cursor = null;
  pages = new Map();
  pagesDoc = null;
  useReadAloudStore.setState({ status: 'idle', reading: null, following: true, loading: false });
}

/** Moves to the sentence before or after the current one; keeps playing, or stays paused on it. */
export async function skipSentence(step: 1 | -1): Promise<void> {
  const { status } = useReadAloudStore.getState();
  if (status === 'idle' || !cursor) return;
  const from = cursor;
  const mine = ++run;
  engine?.cancel();
  try {
    const to = await move(from, step);
    if (mine !== run) return;
    if (!to) {
      // Past the end the reading is over; before the start it begins the first sentence again.
      if (step === 1) stopReadAloud();
      else void resumeAt(from, status);
      return;
    }
    void resumeAt(to, status);
  } catch {
    if (mine === run) stopReadAloud();
  }
}

async function resumeAt(at: Cursor, status: ReadAloudStatus): Promise<void> {
  useReadAloudStore.setState({ following: true });
  if (status === 'playing') return play(at);
  follow(await show(at));
}

/** Moves the reading to the sentence at a point on a page; keeps playing, or stays paused on it. */
async function jumpTo(page: number, x: number, y: number): Promise<void> {
  if (useReadAloudStore.getState().status === 'idle') return;
  try {
    const at = await sentenceAtPoint(page, x, y);
    const { status } = useReadAloudStore.getState();
    if (at && status !== 'idle') await resumeAt(at, status);
  } catch {
    // The page could not be read; the reading carries on where it was.
  }
}

export function setReadAloudVoice(id: string | null): void {
  savePrefs({ voiceId: id, engine: 'browser' });
  if (useReadAloudStore.getState().voiceKind === 'natural') selectBrowser();
  engine?.setVoice?.(id);
  useReadAloudStore.setState({ voiceId: id });
  // Said again in the new voice, rather than finishing the sentence in the old one.
  if (useReadAloudStore.getState().status === 'playing' && cursor) void play(cursor);
}

export function setReadAloudRate(rate: number): void {
  useReadAloudStore.setState({ rate });
  savePrefs({ rate });
  // Said again at the new speed, rather than carrying on at the old one until the sentence ends.
  if (useReadAloudStore.getState().status === 'playing' && cursor) void play(cursor);
}

/** Takes the view back to what is being read and follows it again. */
export function followReadAloud(): void {
  useReadAloudStore.setState({ following: true });
  const { reading } = useReadAloudStore.getState();
  if (reading) follow(reading);
}
