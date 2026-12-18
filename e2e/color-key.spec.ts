import { expect, test, type Page } from '@playwright/test';
import { goToPage, importFixture, waitForProgressSave } from './support/reader';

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
  await page.keyboard.type('edit colour key');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Colour key' })).toBeVisible();
}

test('a colour’s meaning shows wherever the colour does, and persists', { tag: '@smoke' }, async ({
  page,
}) => {
  await openFromGoTo(page);
  const dialog = page.getByRole('dialog', { name: 'Colour key' });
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
  await page.getByRole('button', { name: 'Edit colour key' }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('toolbar', { name: 'Notes review' })).toBeVisible();
});

test('a book can have a key of its own', async ({ page }) => {
  await openFromGoTo(page);
  const dialog = page.getByRole('dialog', { name: 'Colour key' });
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
