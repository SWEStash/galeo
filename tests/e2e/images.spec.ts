import AxeBuilder from '@axe-core/playwright';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { launchApp } from '../helpers/launch';
import { windowControlsOverlap } from '../helpers/window-controls';

const index = path.resolve(import.meta.dirname, '../fixtures/docs/images/index.md');

test('relative images, Markdown or raw HTML, render from opaque galeo://file URLs', async () => {
  const { window, close } = await launchApp(['--', index]);
  try {
    const document = window.getByTestId('document');
    for (const name of ['A red dot', 'A blue square']) {
      const image = document.getByRole('img', { name });
      await expect(image).toHaveAttribute('src', /^galeo:\/\/file\/[0-9a-f-]{36}$/);
      await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
    }
  } finally {
    await close();
  }
});

test('an image that is missing or not an image shows a placeholder', async () => {
  const { window, close } = await launchApp(['--', index]);
  try {
    const refused = window.getByTestId('document').locator('.galeo-image-refused');
    await expect(refused).toHaveText(['Image not shown: pics/gone.png', 'Image not shown: notes.txt']);
  } finally {
    await close();
  }
});

test('the page gets no image the document does not show, and cannot guess one (ADR-004)', async () => {
  const { window: page, close } = await launchApp(['--', index]);
  try {
    const granted = page.getByTestId('document').getByRole('img', { name: 'A red dot' });
    await expect(granted).toHaveAttribute('src', /^galeo:\/\/file\//);
    const url = (await granted.getAttribute('src'))!;
    const results = await page.evaluate(async (grantedUrl) => {
      const { tabs: [record] } = await window.galeo.tabs.snapshot();
      // Images may load from galeo: (the CSP's img-src); nothing else can read them.
      const load = (target: string) =>
        new Promise((resolve) => {
          const image = new Image();
          image.onload = () => resolve('loaded');
          image.onerror = () => resolve('error');
          image.src = target;
        });
      const read = (target: string) => fetch(target).then(() => 'read', () => 'blocked');
      return {
        forged: await window.galeo.documents.resolveImage(record!.id, '/etc/passwd'),
        sibling: await window.galeo.documents.resolveImage(record!.id, 'index.md'),
        guessed: await load('galeo://file/00000000-0000-0000-0000-000000000000'),
        byPath: await load('galeo://file/etc/passwd'),
        granted: await load(grantedUrl),
        fetched: await read(grantedUrl),
      };
    }, url);
    expect(results).toEqual({
      forged: { kind: 'refused', reason: 'not-in-document' },
      sibling: { kind: 'refused', reason: 'not-in-document' },
      guessed: 'error',
      byPath: 'error',
      granted: 'loaded',
      fetched: 'blocked',
    });
  } finally {
    await close();
  }
});

test('an image larger than an icon opens in the viewer, by a click or its Expand button; a linked one follows its link', async () => {
  const zoom = path.resolve(import.meta.dirname, '../fixtures/docs/images/zoom.md');
  const { window, close } = await launchApp(['--', zoom]);
  try {
    const document = window.getByTestId('document');
    const chart = document.getByRole('img', { name: 'A bar chart' });
    await expect.poll(() => chart.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(480);
    // Two charts get a button; the 2 px dot is an icon and gets none.
    await expect(document.getByRole('button', { name: 'Expand image' })).toHaveCount(2);

    await chart.click();
    const viewer = window.getByRole('dialog', { name: 'A bar chart' });
    await expect(viewer).toBeVisible();
    const stage = viewer.getByTestId('zoom-stage');
    await expect(stage.locator('img')).toBeVisible();
    await expect.poll(async () => Number(await stage.getAttribute('data-scale'))).toBeGreaterThan(1);
    // Its bar stays clear of the window controls drawn over the title bar.
    expect(await windowControlsOverlap(window, viewer.getByRole('button', { name: 'Close' }))).toBeNull();
    const fitted = Number(await stage.getAttribute('data-scale'));
    await window.keyboard.press('-');
    await expect.poll(async () => Number(await stage.getAttribute('data-scale'))).toBeLessThan(fitted);
    const results = await new AxeBuilder({ page: window }).setLegacyMode(true).include('[role="dialog"]').analyze();
    expect(results.violations).toEqual([]);
    await window.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);

    // From the keyboard: the image's Expand button, and focus comes back to it.
    const expand = document.getByRole('button', { name: 'Expand image' }).first();
    await expand.focus();
    await window.keyboard.press('Enter');
    await expect(viewer).toBeVisible();
    await window.keyboard.press('Escape');
    await expect(expand).toBeFocused();

    // A linked image: its button opens the viewer, a click on it follows the link.
    await document.getByRole('button', { name: 'Expand image' }).last().click();
    await expect(window.getByRole('dialog', { name: 'A linked chart' })).toBeVisible();
    await window.keyboard.press('Escape');
    await document.getByRole('img', { name: 'A linked chart' }).click();
    await expect(window.getByRole('tab', { selected: true })).toContainText('basic.md');
  } finally {
    await close();
  }
});

test('an SVG with only a viewBox shows in the page and in the viewer, its Expand button on its corner', async () => {
  const doc = path.resolve(import.meta.dirname, '../fixtures/docs/images/viewbox.md');
  const { window, close } = await launchApp(['--', doc]);
  try {
    const document = window.getByTestId('document');
    const drawing = document.getByRole('img', { name: 'A green box' });
    const chart = document.getByRole('img', { name: 'A bar chart' });
    await expect(document.getByRole('button', { name: 'Expand image' })).toHaveCount(2);
    // With no size of its own it fills the column, as a browser shows it; the chart keeps its 480 px.
    await expect.poll(async () => (await drawing.boundingBox())?.width ?? 0).toBeGreaterThan(480);
    expect((await chart.boundingBox())?.width).toBe(480);

    // Each Expand button sits on its own image's top-right corner.
    for (const [image, index] of [[drawing, 0], [chart, 1]] as const) {
      await image.hover();
      const box = (await image.boundingBox())!;
      const button = (await document.getByRole('button', { name: 'Expand image' }).nth(index).boundingBox())!;
      expect(button.x + button.width).toBeCloseTo(box.x + box.width - 4, 0);
      expect(button.y).toBeCloseTo(box.y + 4, 0);
    }

    await drawing.click();
    const viewer = window.getByRole('dialog', { name: 'A green box' });
    await expect(viewer.getByTestId('zoom-stage').locator('img')).toBeVisible();
    const shown = (await viewer.getByTestId('zoom-stage').locator('img').boundingBox())!;
    expect(shown.width / shown.height).toBeCloseTo(2, 1);
    // 100 % is the size its viewBox gives (120 × 60), not the engine's default 300 × 150.
    await viewer.getByRole('button', { name: /^100 %/ }).click();
    await expect.poll(async () => (await viewer.getByTestId('zoom-stage').locator('img').boundingBox())?.width).toBeCloseTo(120, 0);
    expect((await viewer.getByTestId('zoom-stage').locator('img').boundingBox())?.height).toBeCloseTo(60, 0);
  } finally {
    await close();
  }
});

test('a description too long for the viewer\'s bar can be expanded and read in full (#176)', async () => {
  const doc = path.resolve(import.meta.dirname, '../fixtures/docs/images/long-alt.md');
  const { window, close } = await launchApp(['--', doc]);
  try {
    const document = window.getByTestId('document');
    const chart = document.getByRole('img', { name: /^A bar chart of weekly/ });
    await expect.poll(() => chart.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(480);
    await chart.click();
    const viewer = window.getByRole('dialog', { name: /^A bar chart of weekly/ });
    const stage = viewer.getByTestId('zoom-stage');
    const viewport = viewer.getByTestId('zoom-viewport');
    const text = viewer.getByTestId('zoom-description');
    const more = viewer.getByRole('button', { name: 'More' });
    const less = viewer.getByRole('button', { name: 'Less' });
    const place = () => stage.evaluate((element) => [element.dataset['scale'], element.dataset['x']]);
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(text).toHaveCount(0);
    await expect(stage.locator('img')).toBeVisible();
    await window.keyboard.press('-');
    const before = await place();
    const height = (await viewport.boundingBox())!.height;

    // From the keyboard: the whole text, wrapped, in about a quarter of the window at most, scrolling.
    await more.focus();
    await window.keyboard.press('Enter');
    await expect(less).toHaveAttribute('aria-expanded', 'true');
    await expect(less).toBeFocused();
    await expect(text).toHaveText((await chart.getAttribute('alt'))!);
    const size = await text.evaluate((element) => ({ width: [element.scrollWidth, element.clientWidth], text: element.scrollHeight, shown: element.clientHeight, window: innerHeight }));
    expect(size.width[0]).toBe(size.width[1]);
    expect(size.shown).toBeLessThanOrEqual(size.window / 4 + 1);
    expect(size.text).toBeGreaterThan(size.shown);
    expect(await place()).toEqual(before);
    const results = await new AxeBuilder({ page: window }).setLegacyMode(true).include('[role="dialog"]').analyze();
    expect(results.violations).toEqual([]);

    // The arrow keys scroll the text to its end while it has focus; the image stays where it is.
    await text.focus();
    await window.keyboard.press('ArrowDown');
    await expect.poll(() => text.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await window.keyboard.press('End');
    await expect.poll(() => text.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop)).toBeLessThan(2);
    expect(await place()).toEqual(before);

    // Fit uses the space left under the text.
    await window.keyboard.press('0');
    const left = (await viewport.boundingBox())!;
    expect(left.height).toBeLessThan(height);
    const image = (await stage.locator('img').boundingBox())!;
    expect(image.y).toBeGreaterThanOrEqual(left.y);
    expect(image.y + image.height).toBeLessThanOrEqual(left.y + left.height);

    // A click on the text closes it, one on the title opens it; the zoom is kept.
    const fitted = await place();
    await text.click();
    await expect(text).toHaveCount(0);
    await expect(more).toBeFocused();
    expect(await place()).toEqual(fitted);
    await viewer.locator('.zoom-viewer-title').click();
    await expect(text).toBeVisible();

    // Esc closes the viewer with the text open, and each open starts with it closed.
    await window.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);
    await chart.click();
    await expect(more).toBeVisible();
    await expect(text).toHaveCount(0);
    await window.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);

    // A description that fits has nothing to expand.
    await document.getByRole('img', { name: 'A short one' }).click();
    const short = window.getByRole('dialog', { name: 'A short one' });
    await expect(short.getByTestId('zoom-stage').locator('img')).toBeVisible();
    await expect(short.getByRole('button', { name: 'More' })).toHaveCount(0);
  } finally {
    await close();
  }
});
