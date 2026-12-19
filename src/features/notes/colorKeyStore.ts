import { create } from 'zustand';
import { reportSaveError } from '@/app/reportSaveError';
import { effectiveMeanings, MEANING_NAME_MAX, newerColorKey } from '@/lib/colorKey';
import { getColorKey, putColorKey } from '@/lib/storage/repository';
import { onBookDataMerged, onSharedColorKeyMerged } from '@/lib/sync/apply';
import { nextStamp } from '@/lib/sync/clock';
import {
  type ColorKey,
  type ColorMeaning,
  type ColorMeanings,
  type DocId,
  NOTE_COLORS,
  type NoteColor,
} from '@/lib/types';
import { useReaderStore } from '../reader/readerStore';
import { useColorKeyDialogStore } from './colorKeyDialogStore';

interface ColorKeyState {
  docId: DocId | null;
  shared: ColorKey | undefined;
  /** The open book's own key, if it has ever had one. */
  book: ColorKey | undefined;
  load(docId: DocId | null): Promise<void>;
  /** Sets or clears a color's meaning in whichever key the open book uses. */
  setMeaning(color: NoteColor, meaning: ColorMeaning): void;
  /** Replaces every meaning in that key at once. */
  setMeanings(meanings: ColorMeanings): void;
  /** Gives the open book a key of its own (starting from the shared one), or returns it to the shared key. */
  setOwnKey(own: boolean): void;
}

export const bookHasOwnKey = (s: Pick<ColorKeyState, 'book'>) => !!s.book && !s.book.followsShared;

export const useColorKeyStore = create<ColorKeyState>()((set, get) => {
  const saveBook = (book: ColorKey) => {
    const { docId } = get();
    if (!docId) return;
    set({ book });
    putColorKey(docId, book).catch(reportSaveError);
  };

  return {
    docId: null,
    shared: undefined,
    book: undefined,

    async load(docId) {
      set((s) => ({ docId, book: s.docId === docId ? s.book : undefined }));
      const [shared, book] = await Promise.all([getColorKey(null), docId ? getColorKey(docId) : undefined]);
      if (get().docId !== docId) return;
      // An edit made while loading is newer than what was read.
      set((s) => ({ shared: newerColorKey(s.shared, shared), book: newerColorKey(s.book, book) }));
    },

    setMeanings(meanings) {
      const state = get();
      if (bookHasOwnKey(state)) {
        saveBook({ meanings, updatedAt: nextStamp(state.book!.updatedAt) });
        return;
      }
      const shared = { meanings, updatedAt: nextStamp(state.shared?.updatedAt) };
      set({ shared });
      putColorKey(null, shared).catch(reportSaveError);
    },

    setMeaning(color, { icon, name }) {
      const state = get();
      const meanings = { ...effectiveMeanings(state.shared, state.book) };
      const kept = name?.slice(0, MEANING_NAME_MAX);
      if (icon || kept) meanings[color] = { ...(icon && { icon }), ...(kept && { name: kept }) };
      else delete meanings[color];
      get().setMeanings(meanings);
    },

    setOwnKey(own) {
      const { shared, book } = get();
      if (own === bookHasOwnKey(get())) return;
      // A key of its own starts from the one kept for this book, if it holds anything.
      const meanings = book && hasAnyMeaning(book.meanings) ? book.meanings : (shared?.meanings ?? {});
      saveBook({ meanings, updatedAt: nextStamp(book?.updatedAt), ...(!own && { followsShared: true }) });
    },
  };
});

/** What each color means in the open book. */
export function useColorMeanings(): ColorMeanings {
  const shared = useColorKeyStore((s) => s.shared);
  const book = useColorKeyStore((s) => s.book);
  return effectiveMeanings(shared, book);
}

export function useColorMeaning(color: NoteColor): ColorMeaning | undefined {
  return useColorKeyStore((s) => effectiveMeanings(s.shared, s.book)[color]);
}

export function currentMeanings(): ColorMeanings {
  const { shared, book } = useColorKeyStore.getState();
  return effectiveMeanings(shared, book);
}

export const hasAnyMeaning = (meanings: ColorMeanings) => NOTE_COLORS.some((color) => meanings[color]);

useReaderStore.subscribe((state, prev) => {
  if (state.docId === prev.docId) return;
  // The dialog is about the book it was opened over.
  useColorKeyDialogStore.setState({ open: false });
  void useColorKeyStore.getState().load(state.docId);
});

// Keys merged in from another device or a backup take effect on the open book.
onBookDataMerged((docId, data) => {
  const state = useColorKeyStore.getState();
  if (state.docId === docId && data.colorKey)
    useColorKeyStore.setState({ book: newerColorKey(state.book, data.colorKey) });
});
onSharedColorKeyMerged((key) => {
  useColorKeyStore.setState((s) => ({ shared: newerColorKey(s.shared, key) }));
});
