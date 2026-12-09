import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { goToPage, importFixture } from './support/reader';

async function figureCorners(page: Page) {
  const box = await page.locator('.page-sheet[data-page="7"]').boundingBox();
  if (!box) throw new Error('The fixture figure page is missing');
  // Enclose the trajectory and its caption on the fixture's 612×792 page.
  return [
    { x: box.x + (box.width * 88) / 612, y: box.y + (box.height * 226) / 792 },
    { x: box.x + (box.width * 524) / 612, y: box.y + (box.height * 353) / 792 },
  ];
}

test('a vector figure can be selected from the page without entering capture mode', async ({ page }) => {
  await importFixture(page);
  await goToPage(page, 7);
  const target = page.getByRole('button', { name: 'Figure 1.1', exact: true });
  const box = await target.boundingBox();
  const [start, end] = await figureCorners(page);
  expect(box?.x).toBeGreaterThanOrEqual(start.x - 3);
  expect(box && box.x + box.width).toBeLessThanOrEqual(end.x + 3);
  expect(box?.y).toBeGreaterThanOrEqual(start.y - 3);
  expect(box && box.y + box.height).toBeLessThanOrEqual(end.y + 3);

  const axisLabel = page
    .locator('.page-sheet[data-page="7"] .textLayer span')
    .filter({ hasText: /^height$/ });
  await axisLabel.dblclick();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe('height');
  await page.evaluate(() => window.getSelection()?.removeAllRanges());

  await target.click();
  const controls = page.getByRole('group', { name: 'Capture figure' });
  await expect(controls.getByRole('button', { name: 'Save figure' })).toBeVisible();
  await expect(page.locator('.figure-capture-surface')).toHaveCount(0);
  await controls.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByRole('textbox', { name: 'Note text, page 7' })).toBeFocused();
});

test('switching to manual capture clears the detected figure and disables figure targets', async ({
  page,
}) => {
  await importFixture(page);
  await goToPage(page, 7);
  const target = page.getByRole('button', { name: 'Figure 1.1', exact: true });
  const capture = page.getByRole('button', { name: 'Capture figure' });
  await target.press('Enter');
  await expect(page.getByRole('button', { name: 'Save figure' })).toBeVisible();

  await capture.press('Enter');
  await expect(page.getByText('Drag around a figure')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save figure' })).toHaveCount(0);
  await expect(target).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(capture).toBeFocused();
  await expect(target).toBeVisible();
});

test('an embedded image is clickable without a caption but a page scan is not', async ({ page }) => {
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#4466bb';
    ctx.fillRect(0, 0, 16, 16);
    return canvas.toDataURL();
  });
  const pdf = await PDFDocument.create();
  const image = await pdf.embedPng(png);
  pdf.addPage([600, 800]).drawImage(image, { x: 90, y: 440, width: 420, height: 200 });
  const scan = pdf.addPage([600, 800]);
  scan.drawImage(image, { x: 30, y: 30, width: 540, height: 740 });

  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({
    name: 'Images.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await pdf.save()),
  });
  const target = page
    .getByRole('group', { name: 'Page 1', exact: true })
    .getByRole('button', { name: 'Figure' });
  await target.click();
  await expect(page.getByRole('button', { name: 'Save figure' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await goToPage(page, 2);
  await expect(
    page.getByRole('group', { name: 'Page 2', exact: true }).getByRole('button', { name: 'Figure' }),
  ).toHaveCount(0);
});

test('a saved figure shows the selected crop after reload and can be removed or restored', async ({
  page,
}) => {
  await importFixture(page);
  await goToPage(page, 7);
  await page.getByRole('button', { name: 'Capture figure' }).click();
  const [start, end] = await figureCorners(page);
  await page.mouse.click(start.x, start.y);
  await expect(page.getByRole('button', { name: 'Save figure' })).toHaveCount(0);

  // Drawing in reverse should produce the same crop.
  await page.mouse.move(end.x, end.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y, { steps: 6 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Save figure' }).click();
  await expect(page.getByRole('textbox', { name: 'Note text, page 7' })).toHaveCount(0);
  await expect(page.locator('.page-figure')).toHaveCount(1);
  await page.getByRole('button', { name: 'Review notes (1)' }).click();
  await page.reload();

  const crop = page.getByRole('img', { name: 'Saved figure on page 7' }).locator('canvas');
  await expect(crop).toBeVisible();
  const pixels = await crop.evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas;
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height);
    let blue = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 2] > data[i] + 35) blue++;
    }
    return { aspect: width / height, blue };
  });
  expect(pixels.aspect).toBeCloseTo(436 / 127, 1);
  expect(pixels.blue).toBeGreaterThan(50);

  await page.getByRole('button', { name: 'Show figure on page 7 in the book' }).click();
  const figure = page.getByRole('group', { name: 'Figure on page 7', exact: true });
  await expect(figure).toBeVisible();
  await figure.hover();
  await figure.getByRole('button', { name: 'Remove figure' }).click();
  await expect(page.locator('.page-figure')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.page-figure')).toHaveCount(1);
});

test.describe('phone figure capture', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the More menu opens capture and a touch crop can be annotated', async ({ page }) => {
    await importFixture(page);
    await goToPage(page, 7);
    await page.getByRole('button', { name: 'More', exact: true }).tap();
    await page.getByRole('button', { name: 'Capture figure' }).tap();
    const controls = page.getByRole('group', { name: 'Capture figure' });
    await expect(controls.getByText('Drag around a figure')).toBeVisible();

    const [start, end] = await figureCorners(page);
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] });
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
    await controls.getByRole('button', { name: 'Add note' }).click();
    const editor = page.getByRole('textbox', { name: 'Note text, page 7' });
    await expect(editor).toBeFocused();
    await editor.fill('The highest point is halfway along the trajectory.');
    await page.getByRole('button', { name: 'More', exact: true }).click();
    await page.getByRole('button', { name: 'Review notes (1)' }).click();
    await expect(page.getByText('The highest point is halfway along the trajectory.')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Saved figure on page 7' }).locator('canvas')).toBeVisible();
  });
});
