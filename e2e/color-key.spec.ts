import { expect, test, type Page } from '@playwright/test';
import { backToLibrary, goToPage, importFixture, waitForProgressSave } from './support/reader';

test.beforeEach(async ({ page }) => importFixture(page));

const PHRASE = '1.1 Position and Displacement';

async function highlightPhrase(page: Page, button: string): Promise<void> {
  const span = page.locator('.page-sheet[data-page="3"] .textLayer span').filter({ hasText: PHRASE }).first();
  await expect(span).toBeVisible();
  await span.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
  });
  await page.getByRole('button', { name: button }).click();
}

async function openFromGoTo(page: Page): Promise<void> {
  await page.locator('.reader__viewport').focus();
  await page.keyboard.press('g');
  await page.keyboard.type('edit color key');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Color key' })).toBeVisible();
}

test('a color’s meaning shows wherever the color does, and persists', { tag: '@smoke' }, async ({ page }) => {
  await openFromGoTo(page);
  const dialog = page.getByRole('dialog', { name: 'Color key' });
  await dialog.getByRole('button', { name: 'Sage icon: none' }).click();
  await dialog.getByRole('button', { name: 'Key term', exact: true }).click();
  await expect(dialog.getByRole('textbox', { name: 'Meaning of sage' })).toHaveValue('Key term');
  await dialog.getByRole('textbox', { name: 'Meaning of sage' }).fill('Definition');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();

  await goToPage(page, 3);
  await highlightPhrase(page, 'Highlight Sage, Definition');
  await expect(page.locator('.page-mark [data-mark="term"]')).toBeVisible();

  await waitForProgressSave(page);
  await page.reload();
  await expect(page.locator('.page-mark [data-mark="term"]')).toBeVisible();

  await page.keyboard.press('Shift+R');
  await expect(page.getByRole('group', { name: 'Sage, Definition highlight on page 3' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sage, Definition notes and highlights (1)' })).toBeVisible();
  // Esc in the dialog closes it and stays in the review.
  await page.getByRole('button', { name: 'Edit color key' }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('toolbar', { name: 'Notes review' })).toBeVisible();
});

test('a book can have a key of its own', async ({ page }) => {
  await openFromGoTo(page);
  const dialog = page.getByRole('dialog', { name: 'Color key' });
  await dialog.getByRole('button', { name: 'Use a suggested key' }).click();
  const amber = dialog.getByRole('textbox', { name: 'Meaning of amber' });
  await expect(amber).toHaveValue('Important');

  await dialog.getByRole('radio', { name: 'This book’s own key' }).click();
  await amber.fill('Theorem');
  await dialog.getByRole('radio', { name: 'Shared key' }).click();
  await expect(amber).toHaveValue('Important');
  await dialog.getByRole('radio', { name: 'This book’s own key' }).click();
  await expect(amber).toHaveValue('Theorem');

  await page.reload();
  await openFromGoTo(page);
  await expect(amber).toHaveValue('Theorem');
});

test('the key opens from the selection toolbar, and keeps the selection', async ({ page }) => {
  await goToPage(page, 3);
  const span = page.locator('.page-sheet[data-page="3"] .textLayer span').filter({ hasText: PHRASE }).first();
  await span.selectText();
  const toolbar = page.getByRole('toolbar', { name: 'Selection actions' });
  await toolbar.getByRole('button', { name: 'Edit color key' }).click();

  const dialog = page.getByRole('dialog', { name: 'Color key' });
  await dialog.getByRole('button', { name: 'Use a suggested key' }).click();
  await page.keyboard.press('Escape');

  // The same passage is still selected.
  await toolbar.getByRole('button', { name: 'Highlight Amber, Important' }).click();
  await expect(page.locator('.page-mark')).toBeVisible();
});

test('the key can be opened while writing a new note without losing it', async ({ page }) => {
  await goToPage(page, 3);
  const span = page.locator('.page-sheet[data-page="3"] .textLayer span').filter({ hasText: PHRASE }).first();
  await span.selectText();
  await page.getByRole('button', { name: 'Add margin note' }).click();
  const text = page.getByRole('textbox', { name: /Note text/ });
  await expect(text).toBeFocused();
  await page.getByRole('button', { name: 'Edit color key' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Color key' })).toBeHidden();
  await expect(text).toBeVisible();
});

for (const width of [1280, 375]) {
  test(`the color key is offered before there are notes, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.keyboard.press('Shift+R');
    await expect(page.getByRole('heading', { name: 'Nothing to review yet' })).toBeVisible();
    if (width <= 760) await page.getByRole('button', { name: 'More', exact: true }).click();
    const key = page.getByRole('button', { name: 'Edit color key' });
    await expect(key).toContainText('Color key');
    await key.click();
    await expect(page.getByRole('dialog', { name: 'Color key' })).toBeVisible();
  });
}

test('one Esc closes the key opened from a highlight', async ({ page }) => {
  await goToPage(page, 3);
  await highlightPhrase(page, 'Highlight Amber');
  await page
    .locator('.page-sheet[data-page="3"] .textLayer span')
    .filter({ hasText: PHRASE })
    .first()
    .click();
  const toolbar = page.getByRole('toolbar', { name: 'Highlight actions' });
  await toolbar.getByRole('button', { name: 'Edit color key' }).click();
  const dialog = page.getByRole('dialog', { name: 'Color key' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('Reset progress clears the book’s own key and keeps the shared one', async ({ page }) => {
  await openFromGoTo(page);
  const dialog = page.getByRole('dialog', { name: 'Color key' });
  const amber = dialog.getByRole('textbox', { name: 'Meaning of amber' });
  await amber.fill('Everywhere');
  await dialog.getByRole('radio', { name: 'This book’s own key' }).click();
  await amber.fill('Only here');
  await page.keyboard.press('Escape');

  await backToLibrary(page);
  await page.getByRole('button', { name: /^More options for/ }).click();
  await page.getByRole('button', { name: 'Reset progress…' }).click();
  const confirm = page.getByRole('dialog', { name: /Reset/ });
  await expect(confirm).toContainText('its own color key');
  await confirm.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(confirm).toBeHidden();

  await page
    .locator('.book-card')
    .getByRole('button', { name: /^Open / })
    .click();
  await openFromGoTo(page);
  await expect(amber).toHaveValue('Everywhere');
  await expect(dialog.getByRole('radio', { name: 'Shared key' })).toBeChecked();
});
