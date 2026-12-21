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

test('the whole width of a shelf catches a book', async ({ page }) => {
  await threeBooks(page);
  await page.getByRole('button', { name: 'New shelf' }).click();
  await page.getByRole('textbox', { name: 'Shelf name' }).fill('Science');
  await page.keyboard.press('Enter');
  const shelf = page.locator('.shelf').filter({ has: page.getByRole('button', { name: 'Science' }) });
  await card(page, 'Algebra').getByRole('button', { name: 'More options for Algebra' }).click();
  await page.getByRole('button', { name: 'Science', exact: true }).last().click();
  await expect(shelf.locator('.book-card__title')).toHaveText(['Algebra']);

  // Far to the right of the only book on the shelf.
  const box = (await shelf.boundingBox())!;
  const row = await center(page, 'Algebra');
  const start = await center(page, 'Botany');
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 8, row.y, { steps: 8 });
  await expect(shelf).toHaveClass(/is-drop-target/);
  await page.mouse.up();
  await expect(shelf.locator('.book-card__title')).toHaveText(['Algebra', 'Botany']);
});

test('drag shelves into order, and rows in the list view', async ({ page }) => {
  await threeBooks(page);
  for (const name of ['First', 'Second']) {
    await page.getByRole('button', { name: 'New shelf' }).click();
    await page.getByRole('textbox', { name: 'Shelf name' }).fill(name);
    await page.keyboard.press('Enter');
  }
  const headings = page.locator('.shelf__toggle');
  await expect(headings).toHaveText(['First', 'Second']);
  const from = (await page.getByRole('button', { name: 'Second', exact: true }).boundingBox())!;
  const to = (await page.getByRole('button', { name: 'First', exact: true }).boundingBox())!;
  await page.mouse.move(from.x + 10, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 10, to.y, { steps: 8 });
  await page.mouse.up();
  await expect(headings).toHaveText(['Second', 'First']);
  // Dragging a heading doesn't also fold its shelf.
  await expect(page.getByRole('button', { name: 'Second', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );

  await page.getByRole('button', { name: 'List', exact: true }).click();
  // Measure only after scrolling: both rows have to be where the pointer will go.
  await card(page, 'Botany').scrollIntoViewIfNeeded();
  const row = (await card(page, TITLE).boundingBox())!;
  const start = await center(page, 'Botany');
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(row.x + row.width / 2, row.y + 4, { steps: 8 });
  await page.mouse.up();
  await expect(titles(page)).toHaveText(['Botany', TITLE, 'Algebra']);

  await page.reload();
  await expect(headings).toHaveText(['Second', 'First']);
  await expect(titles(page)).toHaveText(['Botany', TITLE, 'Algebra']);
  await expect(page.locator('.library__grid--list')).toBeVisible();
});

test('a new name shows in the reader too', async ({ page }) => {
  await importFixture(page);
  await backToLibrary(page);
  await page.getByRole('button', { name: `More options for ${TITLE}` }).click();
  await page.getByRole('button', { name: 'Rename…' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('Mechanics');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /^Open Mechanics,/ }).click();
  await expect(page.locator('.reader__title')).toHaveText('Mechanics');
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
