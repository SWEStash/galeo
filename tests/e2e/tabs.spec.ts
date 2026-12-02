import AxeBuilder from '@axe-core/playwright';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchApp } from '../helpers/launch';
import { dragOverStrip } from '../helpers/tab-drag';

const docs = path.resolve(import.meta.dirname, '../fixtures/docs');
const index = path.join(docs, 'links/index.md');

const shown = (window: Page) => window.locator('[data-testid="tab-panel"][data-active="true"]');
const snapshot = (page: Page) => page.evaluate(() => window.galeo.tabs.snapshot());

test('opens every file of the launch in its own tab and shows the first', async () => {
  const files = ['basic.md', 'gfm.md', 'math.md'].map((name) => path.join(docs, name));
  const { window, close } = await launchApp(['--', ...files]);
  try {
    await expect(window.getByTestId('tab-panel')).toHaveCount(3);
    await expect(shown(window)).toHaveCount(1);
    await expect(shown(window).getByTestId('document')).toBeVisible();
    const tabs = await snapshot(window);
    expect(tabs.tabs.map((tab) => tab.path)).toEqual(files);
    // The page activated the first tab and told main.
    await expect.poll(async () => (await snapshot(window)).active).toBe(tabs.tabs[0]!.id);
  } finally {
    await close();
  }
});

test('Ctrl+click opens a local link in a new tab behind this one', async () => {
  const { window, close } = await launchApp(['--', index]);
  try {
    await expect(shown(window).locator('h1')).toHaveText('Links index');
    await shown(window).getByTestId('document').getByRole('link', { name: 'Other document' }).click({ modifiers: ['ControlOrMeta'] });
    await expect(window.getByTestId('tab-panel')).toHaveCount(2);
    const tabs = await snapshot(window);
    expect(tabs.tabs.map((tab) => path.basename(tab.path))).toEqual(['index.md', 'other.md']);
    expect(tabs.active).toBe(tabs.tabs[0]!.id);
    await expect(shown(window).locator('h1')).toHaveText('Links index');
  } finally {
    await close();
  }
});

const five = ['basic.md', 'gfm.md', 'math.md', 'frontmatter.md', 'sample.log'].map((name) => path.join(docs, name));
const tabNames = (window: Page) => window.getByRole('tab').allTextContents();
const selected = (window: Page) => window.getByRole('tab', { selected: true });

async function withTabs(run: (window: Page) => Promise<void>) {
  const { window, close } = await launchApp(['--', ...five]);
  try {
    await expect(window.getByRole('tab')).toHaveCount(5);
    await expect(selected(window)).toContainText('basic.md');
    await run(window);
  } finally {
    await close();
  }
}

test('the tab bar is an ARIA tablist whose tabs control their panels', async () => {
  await withTabs(async (window) => {
    const list = window.getByRole('tablist', { name: 'Open documents' });
    await expect(list).toBeVisible();
    const tab = selected(window);
    const panel = window.locator(`#${await tab.getAttribute('aria-controls')}`);
    await expect(panel).toHaveAttribute('role', 'tabpanel');
    await expect(panel).toHaveAttribute('data-active', 'true');
    const results = await new AxeBuilder({ page: window }).setLegacyMode(true).include('.tab-bar').analyze();
    expect(results.violations).toEqual([]);
  });
});

test('Ctrl+Tab and Ctrl+Shift+Tab cycle through the tabs', async () => {
  await withTabs(async (window) => {
    await window.keyboard.press('Control+Tab');
    await expect(selected(window)).toContainText('gfm.md');
    await expect(shown(window).getByTestId('document')).toBeVisible();
    await window.keyboard.press('Control+Shift+Tab');
    await window.keyboard.press('Control+Shift+Tab');
    await expect(selected(window)).toContainText('sample.log');
  });
});

test('Ctrl+PgDn and Ctrl+PgUp move to the next and previous tab', async () => {
  await withTabs(async (window) => {
    await window.keyboard.press('ControlOrMeta+PageDown');
    await expect(selected(window)).toContainText('gfm.md');
    await window.keyboard.press('ControlOrMeta+PageUp');
    await expect(selected(window)).toContainText('basic.md');
  });
});

test('Ctrl+1…8 go to that tab and Ctrl+9 to the last', async () => {
  await withTabs(async (window) => {
    await window.keyboard.press('ControlOrMeta+3');
    await expect(selected(window)).toContainText('math.md');
    await window.keyboard.press('ControlOrMeta+9');
    await expect(selected(window)).toContainText('sample.log');
    await window.keyboard.press('ControlOrMeta+8');
    await expect(selected(window)).toContainText('sample.log');
  });
});

test('Ctrl+W closes the tab and shows its right neighbour; Ctrl+Shift+T brings it back', async () => {
  await withTabs(async (window) => {
    await window.keyboard.press('ControlOrMeta+2');
    await window.keyboard.press('ControlOrMeta+W');
    await expect(window.getByRole('tab')).toHaveCount(4);
    await expect(selected(window)).toContainText('math.md');
    await window.keyboard.press('ControlOrMeta+Shift+T');
    await expect(window.getByRole('tab')).toHaveCount(5);
    expect(await tabNames(window)).toEqual(five.map((file) => path.basename(file)));
    await expect(selected(window)).toContainText('gfm.md');
  });
});

test('Ctrl+Shift+PgUp and Ctrl+Shift+PgDn move the tab', async () => {
  await withTabs(async (window) => {
    await window.keyboard.press('ControlOrMeta+Shift+PageDown');
    await expect(window.getByRole('tab').nth(1)).toContainText('basic.md');
    await window.keyboard.press('ControlOrMeta+Shift+PageUp');
    await expect(window.getByRole('tab').nth(0)).toContainText('basic.md');
    await expect(selected(window)).toContainText('basic.md');
  });
});

test('in the tab bar, arrows move between tabs, Enter shows one and Delete closes it', async () => {
  await withTabs(async (window) => {
    await selected(window).focus();
    await window.keyboard.press('ArrowRight');
    await expect(selected(window)).toContainText('basic.md');
    await window.keyboard.press('Enter');
    await expect(selected(window)).toContainText('gfm.md');
    await window.keyboard.press('Delete');
    await expect(window.getByRole('tab')).toHaveCount(4);
    await expect(window.getByRole('tab').filter({ hasText: 'gfm.md' })).toHaveCount(0);
  });
});

test('clicking a tab shows it; its ✕ and a middle-click close it', async () => {
  await withTabs(async (window) => {
    await window.getByRole('tab').filter({ hasText: 'math.md' }).click();
    await expect(selected(window)).toContainText('math.md');
    // ✕ shows on the tab under the pointer (and the shown one).
    const gfm = window.getByRole('tab').filter({ hasText: 'gfm.md' });
    await gfm.hover();
    await gfm.locator('.tab-close').click();
    await expect(window.getByRole('tab')).toHaveCount(4);
    await window.getByRole('tab').filter({ hasText: 'sample.log' }).click({ button: 'middle' });
    await expect(window.getByRole('tab')).toHaveCount(3);
    await expect(selected(window)).toContainText('math.md');
  });
});

test('dragging a tab moves it to where it is dropped', async () => {
  await withTabs(async (window) => {
    const fourth = window.getByRole('tab').nth(3);
    const box = (await fourth.boundingBox())!;
    // Past the middle of the fourth tab: the insertion point is after it.
    await window.getByRole('tab').nth(0).locator('.tab-label').dragTo(fourth, { targetPosition: { x: box.width * 0.75, y: box.height / 2 } });
    await expect.poll(() => tabNames(window)).toEqual(['gfm.md', 'math.md', 'frontmatter.md', 'basic.md', 'sample.log']);
    await expect(window.getByTestId('tab-caret')).toHaveCount(0);
  });
});

test('when tabs overflow, they shrink, then the strip scrolls with the shown tab in view', async () => {
  // Distinct paths: a launch naming one file twice gets one tab. Missing files are tabs all the same.
  const many = Array.from({ length: 30 }, (_, n) => path.join(docs, `overflow-${n}.md`));
  const { window, close } = await launchApp(['--', ...many]);
  try {
    await expect(window.getByRole('tab')).toHaveCount(30);
    const width = await window.getByRole('tab').first().evaluate((tab) => tab.getBoundingClientRect().width);
    expect(width).toBeLessThan(200);
    await window.keyboard.press('ControlOrMeta+9');
    await expect(selected(window)).toBeInViewport();
    // + stands after the strip while it scrolls, never over a tab.
    await expect(window.locator('.tab-strip [data-testid="tab-new"]')).toHaveCount(0);
    const plus = (await window.getByTestId('tab-new').boundingBox())!;
    const strip = (await window.locator('.tab-strip').boundingBox())!;
    expect(plus.x).toBeGreaterThanOrEqual(strip.x + strip.width);
    // However many tabs, the end of the bar still drags the window.
    const grip = window.getByTestId('window-grip');
    expect((await grip.boundingBox())!.width).toBeGreaterThanOrEqual(40);
    expect(await grip.evaluate((element) => getComputedStyle(element).getPropertyValue('-webkit-app-region'))).toBe('drag');
  } finally {
    await close();
  }
});

test('overflowing tabs scroll without a keyboard: ‹ › buttons and the wheel move the strip, never the shown tab', async () => {
  const many = Array.from({ length: 30 }, (_, n) => path.join(docs, `overflow-${n}.md`));
  const { window, close } = await launchApp(['--', ...many]);
  const strip = window.locator('.tab-strip');
  const scrollLeft = () => strip.evaluate((element) => element.scrollLeft);
  try {
    await expect(window.getByRole('tab')).toHaveCount(30);
    const left = window.getByRole('button', { name: 'Scroll tabs left' });
    const right = window.getByRole('button', { name: 'Scroll tabs right' });
    // The first tab is shown, so the strip is at its start.
    await expect(left).toBeDisabled();
    await expect(right).toBeEnabled();
    const shownTab = await selected(window).textContent();
    await right.click();
    await expect.poll(scrollLeft).toBeGreaterThan(100);
    await expect(left).toBeEnabled();
    await expect(selected(window)).toHaveText(shownTab!);
    // The mouse wheel over the strip scrolls it back, and still doesn't switch tabs.
    const before = await scrollLeft();
    await strip.hover();
    await window.mouse.wheel(0, -2000);
    await expect.poll(scrollLeft).toBeLessThan(before);
    await expect(selected(window)).toHaveText(shownTab!);
    // Mouse affordances only: Ctrl+Tab and Ctrl+1–9 are the keyboard's way along the tabs.
    await expect(left).toHaveAttribute('tabindex', '-1');
    const results = await new AxeBuilder({ page: window }).setLegacyMode(true).include('[data-testid="tab-bar"]').analyze();
    expect(results.violations).toEqual([]);
  } finally {
    await close();
  }
});

test('a tab held near either end of an overflowing tab bar scrolls it, and the caret follows (#120)', async () => {
  const many = Array.from({ length: 30 }, (_, n) => path.join(docs, `overflow-${n}.md`));
  const { window, close } = await launchApp(['--', ...many]);
  const strip = window.locator('.tab-strip');
  const scroll = () => strip.evaluate((element) => ({ left: element.scrollLeft, max: element.scrollWidth - element.clientWidth, width: element.clientWidth }));
  const caret = () => window.getByTestId('tab-caret').evaluate((element) => (element as HTMLElement).offsetLeft);
  try {
    await expect(window.getByRole('tab')).toHaveCount(30);
    const { width } = await scroll();
    expect((await scroll()).left).toBe(0);
    // Entering at the right end, 30 px inside (past the few pixels where Chromium scrolls a drag by
    // itself), and held there: no wheel, no further moves.
    await dragOverStrip(window.locator('.tab-strip'), 'dragenter', width - 30);
    await expect
      .poll(
        async () => {
          const { left, max } = await scroll();
          return max - left;
        },
        { timeout: 15_000 },
      )
      .toBeLessThan(2);
    // The caret now stands among the last tabs, which were hidden before.
    const last = await window.getByRole('tab').last().evaluate((element) => (element as HTMLElement).offsetLeft);
    expect(await caret()).toBeGreaterThan(last - width);
    // In the middle, it stays put; at the left end it scrolls back, then stops when the drag leaves.
    await dragOverStrip(window.locator('.tab-strip'), 'dragover', width / 2);
    const still = (await scroll()).left;
    await window.waitForTimeout(200);
    expect((await scroll()).left).toBe(still);
    await dragOverStrip(window.locator('.tab-strip'), 'dragover', 20);
    await expect.poll(async () => (await scroll()).left).toBeLessThan(still - 100);
    await dragOverStrip(window.locator('.tab-strip'), 'dragleave', 20);
    await expect(window.getByTestId('tab-caret')).toHaveCount(0);
    const left = (await scroll()).left;
    await window.waitForTimeout(200);
    expect((await scroll()).left).toBe(left);
  } finally {
    await close();
  }
});

test('tabs that fit show no scroll buttons', async () => {
  const { window, close } = await launchApp(['--', path.join(docs, 'basic.md'), path.join(docs, 'gfm.md')]);
  try {
    await expect(window.getByRole('tab')).toHaveCount(2);
    await expect(window.getByRole('button', { name: /Scroll tabs/ })).toHaveCount(0);
  } finally {
    await close();
  }
});
