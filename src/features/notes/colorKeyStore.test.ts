import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DB_NAME, resetDBForTests } from '@/lib/storage/db';
import {
  deleteDocument,
  getBookData,
  getColorKey,
  listDocIdsWithData,
  resetBookProgress,
} from '@/lib/storage/repository';
import { buildBackup, parseBackup, restoreBackup } from '@/lib/sync/backup';
import { bookHasOwnKey, currentMeanings, useColorKeyStore } from './colorKeyStore';

const BOOK = 'a'.repeat(64);
const store = useColorKeyStore;

async function wipe(): Promise<void> {
  await resetDBForTests();
  await new Promise<void>((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = req.onerror = req.onblocked = () => resolve();
  });
}

beforeEach(async () => {
  await wipe();
  store.setState({ docId: null, shared: undefined, book: undefined });
  await store.getState().load(BOOK);
});
afterEach(resetDBForTests);

const saved = (docId: string | null) =>
  vi.waitFor(async () => expect(await getColorKey(docId)).toBeDefined());

describe('the color key', () => {
  it('sets and clears meanings in the shared key', async () => {
    store.getState().setMeaning('sky', { icon: 'term', name: 'Key term' });
    expect(currentMeanings()).toEqual({ sky: { icon: 'term', name: 'Key term' } });
    await saved(null);
    store.getState().setMeaning('sky', { name: '' });
    expect(currentMeanings()).toEqual({});
    await vi.waitFor(async () => expect((await getColorKey(null))?.meanings).toEqual({}));
  });

  it('gives a book its own copy, and remembers it after returning to the shared key', async () => {
    store.getState().setMeaning('amber', { icon: 'important' });
    store.getState().setOwnKey(true);
    expect(bookHasOwnKey(store.getState())).toBe(true);
    store.getState().setMeaning('amber', { icon: 'person', name: 'Character' });
    expect(store.getState().shared?.meanings.amber).toEqual({ icon: 'important' });
    expect(currentMeanings().amber?.name).toBe('Character');

    store.getState().setOwnKey(false);
    expect(currentMeanings().amber).toEqual({ icon: 'important' });
    store.getState().setOwnKey(true);
    expect(currentMeanings().amber?.name).toBe('Character');
  });

  it('is deleted with its book and travels in backups', async () => {
    store.getState().setMeaning('amber', { name: 'Everywhere' });
    store.getState().setOwnKey(true);
    store.getState().setMeaning('amber', { name: 'Here' });
    await vi.waitFor(async () =>
      expect((await getBookData(BOOK)).colorKey?.meanings.amber?.name).toBe('Here'),
    );
    expect(await listDocIdsWithData()).toContain(BOOK);

    const backup = parseBackup(JSON.parse(JSON.stringify(await buildBackup())));
    await deleteDocument(BOOK);
    expect(await getColorKey(BOOK)).toBeUndefined();
    await wipe();
    await restoreBackup(backup);
    expect((await getColorKey(BOOK))?.meanings.amber?.name).toBe('Here');
    expect((await getColorKey(null))?.meanings.amber?.name).toBe('Everywhere');
  });

  it('is cleared by a progress reset, leaving the shared key', async () => {
    store.getState().setMeaning('amber', { name: 'Everywhere' });
    store.getState().setOwnKey(true);
    store.getState().setMeaning('amber', { name: 'Here' });
    await vi.waitFor(async () => expect((await getColorKey(BOOK))?.meanings.amber?.name).toBe('Here'));
    const before = (await getColorKey(BOOK))!;

    await resetBookProgress(BOOK);
    const after = (await getColorKey(BOOK))!;
    expect(after).toMatchObject({ meanings: {}, followsShared: true });
    // Newer than the old key, so a copy of that elsewhere can't bring it back.
    expect(after.updatedAt).toBeGreaterThan(before.updatedAt);
    expect((await getColorKey(null))?.meanings.amber?.name).toBe('Everywhere');

    // A new key of its own starts from the shared one again.
    useColorKeyStore.setState({ book: after });
    store.getState().setOwnKey(true);
    expect(currentMeanings().amber?.name).toBe('Everywhere');
  });
});
