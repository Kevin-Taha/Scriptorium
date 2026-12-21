import { expect, type Page, test } from '@playwright/test';
import { backToLibrary, importFixture, TITLE } from './support/reader';

/** Three books without three imports: copies of the imported one under other names. */
async function threeBooks(page: Page): Promise<void> {
  await importFixture(page);
  await backToLibrary(page);
  await page.evaluate(async () => {
    const open = indexedDB.open('scriptorium');
    const db = await new Promise<IDBDatabase>((resolve) => {
      open.onsuccess = () => resolve(open.result);
    });
    const store = db.transaction('documents', 'readwrite').objectStore('documents');
    const read = store.getAll();
    await new Promise((resolve) => {
      read.onsuccess = () => {
        const [book] = read.result;
        store.put({ ...book, id: 'second', title: 'Algebra', lastOpenedAt: 2 });
        store.put({ ...book, id: 'third', title: 'Botany', lastOpenedAt: 1 });
        store.transaction.oncomplete = resolve;
      };
    });
    db.close();
  });
  await page.reload();
  await expect(page.locator('.book-card')).toHaveCount(3);
}

const titles = (page: Page) => page.locator('.book-card__title');
const card = (page: Page, title: string) => page.locator('.book-card').filter({ hasText: title });

async function center(page: Page, title: string) {
  const box = (await card(page, title).locator('.book-card__cover').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width };
}

async function drag(page: Page, from: string, to: { x: number; y: number }): Promise<void> {
  const start = await center(page, from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
}

test('drag books into order and onto a shelf, and keep it after a reload', async ({ page }) => {
  await threeBooks(page);
  await expect(titles(page)).toHaveText([TITLE, 'Algebra', 'Botany']);

  const first = await center(page, TITLE);
  await drag(page, 'Botany', { x: first.x - first.width / 4, y: first.y });
  await expect(titles(page)).toHaveText(['Botany', TITLE, 'Algebra']);
  await expect(page.getByRole('combobox', { name: 'Sort' })).toHaveValue('custom');
  // The drag didn't open the book.
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'New shelf' }).click();
  await page.getByRole('textbox', { name: 'Shelf name' }).fill('Science');
  await page.keyboard.press('Enter');
  const shelf = page.locator('.shelf').filter({ has: page.getByRole('button', { name: 'Science' }) });
  const empty = (await shelf.locator('.shelf__empty').boundingBox())!;
  await drag(page, 'Algebra', { x: empty.x + empty.width / 2, y: empty.y + empty.height / 2 });
  await expect(shelf.locator('.book-card__title')).toHaveText(['Algebra']);

  await page.reload();
  await expect(titles(page)).toHaveText(['Algebra', 'Botany', TITLE]);
  await expect(shelf.locator('.book-card__title')).toHaveText(['Algebra']);
});

test('Escape abandons a drag', async ({ page }) => {
  await threeBooks(page);
  const start = await center(page, 'Botany');
  const first = await center(page, TITLE);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(first.x - first.width / 4, first.y, { steps: 8 });
  await expect(page.locator('.book-ghost')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('.book-ghost')).toHaveCount(0);
  await expect(titles(page)).toHaveText([TITLE, 'Algebra', 'Botany']);
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('a long press picks a book up', async ({ page }) => {
    await threeBooks(page);
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', point?: { x: number; y: number }) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
    await card(page, 'Algebra').scrollIntoViewIfNeeded();
    const from = await center(page, 'Algebra');
    const to = await center(page, TITLE);

    await touch('touchStart', from);
    await expect(page.locator('.book-ghost')).toBeVisible();
    for (let step = 1; step <= 6; step++) {
      const x = from.x + ((to.x - to.width / 4 - from.x) * step) / 6;
      await touch('touchMove', { x, y: from.y + ((to.y - from.y) * step) / 6 });
    }
    await touch('touchEnd');
    await expect(titles(page)).toHaveText(['Algebra', TITLE, 'Botany']);
  });
});
