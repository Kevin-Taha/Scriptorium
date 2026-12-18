import { expect, test, type Page } from '@playwright/test';
import { addNote, importFixture } from './support/reader';

test.beforeEach(async ({ page }) => {
  await importFixture(page);
  await addNote(page, 'A note to review');
  await page.keyboard.press('Shift+R');
  await expect(page.getByRole('toolbar', { name: 'Notes review' })).toBeVisible();
});

/** Names of visible toolbar controls that reach past either side of the window. */
function offscreen(page: Page): Promise<string[]> {
  return page.getByRole('toolbar', { name: 'Notes review' }).evaluate((toolbar) =>
    [...toolbar.querySelectorAll('button, input')]
      .filter((el) => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && (box.left < 0 || box.right > document.documentElement.clientWidth);
      })
      .map((el) => el.getAttribute('aria-label') ?? el.textContent ?? ''),
  );
}

for (const width of [320, 375, 600, 760, 761, 900, 1280]) {
  test(`every review control is within a ${width}px window`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    expect(await offscreen(page)).toEqual([]);
    const more = page.getByRole('button', { name: 'More' });
    if (width > 760) {
      await expect(more).toBeHidden();
      await expect(page.getByRole('button', { name: 'Export Markdown' })).toBeVisible();
      return;
    }
    await more.click();
    await expect(page.getByRole('radio', { name: 'Dense' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Export Markdown' })).toBeVisible();
    expect(await offscreen(page)).toEqual([]);
  });
}

test('the phone menu works, and Esc closes it without leaving the review', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 720 });
  const more = page.getByRole('button', { name: 'More' });
  const density = page.getByRole('radio', { name: 'Dense' });
  await expect(density).toBeHidden();

  await more.click();
  await density.click();
  await expect(density).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(density).toBeHidden();
  await expect(more).toBeFocused();
  await expect(page.getByRole('toolbar', { name: 'Notes review' })).toBeVisible();

  // A dialog opened from the menu closes it, and hands focus back to More.
  await more.click();
  await page.getByRole('button', { name: 'Edit colour key' }).click();
  await expect(page.getByRole('dialog', { name: 'Colour key' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  await expect(density).toBeHidden();
});
