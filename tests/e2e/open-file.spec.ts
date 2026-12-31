import AxeBuilder from '@axe-core/playwright';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchApp } from '../helpers/launch';

const docs = path.resolve(import.meta.dirname, '../fixtures/docs');
const basic = path.join(docs, 'basic.md');
const gfm = path.join(docs, 'gfm.md');
const math = path.join(docs, 'math.md');
const binary = path.join(docs, 'binary.bin');

const paths = async (page: Page) => (await page.evaluate(() => window.galeo.tabs.snapshot())).tabs.map((tab) => tab.path);
const shown = async (page: Page) => {
  const snapshot = await page.evaluate(() => window.galeo.tabs.snapshot());
  return snapshot.tabs.find((tab) => tab.id === snapshot.active)?.path;
};
/** Main's file dialog answers with these files in test runs (empty: cancelled). */
const picking = (files: string[]) => ({ env: { GALEO_TEST_OPEN_FILES: files.join(path.delimiter) } });

async function menuAction(window: Page, opener: string, name: string) {
  await window.getByTestId(opener).click();
  await window.getByRole('menuitem', { name }).click();
  // Used while it still animates in, a menu stays until that ends; the next one opened would show beside it.
  await expect(window.getByRole('menu')).toHaveCount(0);
}

test('Ctrl+O opens each picked file in a tab of the window', async () => {
  const { window, close } = await launchApp(['--', basic], picking([gfm, math]));
  try {
    await expect(window.getByRole('tab')).toHaveCount(1);
    await window.keyboard.press('ControlOrMeta+O');
    await expect.poll(() => paths(window)).toEqual([basic, gfm, math]);
  } finally {
    await close();
  }
});

test('a picked file already open is shown, not opened again', async () => {
  const { window, close } = await launchApp(['--', basic, gfm], picking([basic]));
  try {
    await expect(window.getByRole('tab')).toHaveCount(2);
    await window.getByRole('tab', { name: /gfm\.md/ }).click();
    await expect.poll(() => shown(window)).toBe(gfm);
    await window.keyboard.press('ControlOrMeta+O');
    await expect.poll(() => shown(window)).toBe(basic);
    expect(await paths(window)).toEqual([basic, gfm]);
  } finally {
    await close();
  }
});

test('a cancelled pick opens nothing', async () => {
  const { window, close } = await launchApp(['--', basic], picking([]));
  try {
    await expect(window.getByRole('tab')).toHaveCount(1);
    await window.keyboard.press('ControlOrMeta+O');
    // The palette's Open file… takes the same path; once it has run, the cancelled pick has too.
    await window.keyboard.press('ControlOrMeta+Shift+P');
    await window.getByTestId('palette').getByRole('combobox').fill('Open file');
    await window.keyboard.press('Enter');
    await expect(window.getByTestId('palette')).toHaveCount(0);
    expect(await paths(window)).toEqual([basic]);
  } finally {
    await close();
  }
});

test("a picked file galeo can't show says so, as any other open does", async () => {
  const { window, close } = await launchApp(['--', basic], picking([binary]));
  try {
    await expect(window.getByRole('tab')).toHaveCount(1);
    await window.keyboard.press('ControlOrMeta+O');
    await expect(window.getByTestId('document-state').locator('.document-state-title')).toHaveText('This looks like a binary file');
  } finally {
    await close();
  }
});

test("the tab bar's + and the profile menu run quick open and Open file…, as their keys do", async () => {
  const { window, close } = await launchApp(['--', basic], picking([math]));
  try {
    await expect(window.getByRole('tab')).toHaveCount(1);
    for (const opener of ['tab-new', 'profile-chip']) {
      await menuAction(window, opener, 'Quick open…');
      await expect(window.getByTestId('quick-open').getByRole('combobox')).toBeFocused();
      await window.keyboard.press('Escape');
      await expect(window.getByTestId('quick-open')).toHaveCount(0);
    }
    await menuAction(window, 'tab-new', 'Open file…');
    await expect.poll(() => paths(window)).toEqual([basic, math]);
    await expect.poll(() => shown(window)).toBe(math);
    await window.keyboard.press('ControlOrMeta+W');
    await expect.poll(() => paths(window)).toEqual([basic]);
    await menuAction(window, 'profile-chip', 'Open file…');
    await expect.poll(() => paths(window)).toEqual([basic, math]);
  } finally {
    await close();
  }
});

test("the + menu names each item with its key and passes axe", async () => {
  const { window, close } = await launchApp(['--', basic]);
  try {
    await expect(window.getByRole('tab')).toHaveCount(1);
    await expect(window.getByTestId('tab-new')).toHaveAccessibleName('Open a file');
    await window.getByTestId('tab-new').click();
    await expect(window.getByRole('menu')).toBeVisible();
    const key = (letter: string) => (process.platform === 'darwin' ? `⌘${letter}` : `Ctrl+${letter}`);
    await expect(window.getByRole('menuitem')).toHaveText([`Quick open… ${key('P')}`, `Open file… ${key('O')}`]);
    const menu = await new AxeBuilder({ page: window }).setLegacyMode(true).include('[role="menu"]').analyze();
    expect(menu.violations).toEqual([]);
    await window.keyboard.press('Escape');
    await expect(window.getByTestId('tab-new')).toBeFocused();
  } finally {
    await close();
  }
});
