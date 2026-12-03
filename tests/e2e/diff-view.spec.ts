import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchApp, removeTempHome, tempHome } from '../helpers/launch';
import { saveFile } from '../helpers/save';

const fixtures = path.resolve(import.meta.dirname, '../fixtures/diff');
const shownDocument = (window: Page) => window.locator('[data-testid="tab-panel"][data-active="true"] [data-testid="document"]');
const table = (window: Page) => shownDocument(window).locator('[role=table]');
const rows = (window: Page) => shownDocument(window).locator('.galeo-diff-body [role=row]');
const row = (window: Page, line: number) => shownDocument(window).locator(`.galeo-diff-body [role=row][aria-rowindex="${line}"]`);
const cells = (window: Page, line: number) => row(window, line).locator('[role=cell]').allTextContents();
const banner = (window: Page) => window.locator('[data-testid="tab-panel"][data-active="true"] [data-testid="document-banner"]');

/** A temp home with these fixtures copied in, and these texts written; `files[name]` is each one's path. */
function setUp(copies: string[], texts: Record<string, string> = {}) {
  const home = tempHome();
  const folder = path.join(home, 'files');
  mkdirSync(folder);
  const files: Record<string, string> = {};
  for (const name of copies) copyFileSync(path.join(fixtures, name), (files[name] = path.join(folder, name)));
  for (const [name, text] of Object.entries(texts)) writeFileSync((files[name] = path.join(folder, name)), text);
  return { home, files };
}

test('a .diff opens as a diff: a header for each file, both line numbers, a mark on each change (#124)', async () => {
  const { home, files } = setUp(['change.diff']);
  const { window, close } = await launchApp(['--', files['change.diff']!], { home });
  try {
    await expect(table(window)).toHaveAttribute('aria-label', 'change.diff');
    await expect(window.getByTestId('status-view')).toHaveText('Diff');
    await expect(row(window, 1)).toHaveText('a.txt   +2 −1');
    expect(await cells(window, 7)).toEqual(['2', '', '−', 'two']);
    expect(await cells(window, 8)).toEqual(['', '2', '+', 'TWO']);
    expect(await cells(window, 14)).toEqual(['8', '8', '', 'eight']);
    await expect(row(window, 16)).toHaveClass(/galeo-diff-note/);
    await expect(row(window, 17)).toHaveText('added.md   new   +1 −0');
    await expect(row(window, 24)).toHaveText('deleted.txt   deleted   +0 −1');
    await expect(row(window, 31)).toHaveText('img.bin   binary');
    await expect(row(window, 34)).toHaveText('old-name.md → new-name.md   renamed   +0 −0');
    await expect(row(window, 8).locator('[aria-label=added]')).toHaveText('+');
    // Ctrl+\ has nothing to split.
    await window.keyboard.press('ControlOrMeta+\\');
    await expect(window.getByTestId('status-message')).toHaveText('No split view for diff files');
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('a format-patch .patch shows its commit as a header, then its files (#124)', async () => {
  const { home, files } = setUp(['change.patch']);
  const { window, close } = await launchApp(['--', files['change.patch']!], { home });
  try {
    await expect(row(window, 1)).toHaveText(/^Change several files {3}Tester <t@example\.com>, /);
    await expect(row(window, 1)).toHaveClass(/galeo-diff-commit/);
    await expect(row(window, 6)).toHaveText('A body line.');
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('a long patch draws only the rows in view, keeps its file header on top, and Ctrl+U keeps the line (#124)', async () => {
  const body = Array.from({ length: 3000 }, (_, n) => ` context ${n + 1}`).join('\n');
  const text = `diff --git a/long.txt b/long.txt\n--- a/long.txt\n+++ b/long.txt\n@@ -1,3000 +1,3000 @@\n${body}\n`;
  const { home, files } = setUp([], { 'long.diff': text });
  const { window, close } = await launchApp(['--', files['long.diff']!], { home });
  try {
    await expect(row(window, 1)).toBeVisible();
    expect(await rows(window).count()).toBeLessThan(200);
    await table(window).focus();
    for (let page = 0; page < 30; page++) await window.keyboard.press('PageDown');
    const sticky = shownDocument(window).locator('.galeo-diff-sticky .galeo-diff-row');
    await expect(sticky).toBeVisible();
    await expect(sticky).toHaveText('long.txt   +0 −0');
    const top = await shownDocument(window).evaluate((element) => element.scrollTop);
    expect(top).toBeGreaterThan(0);
    // The line under the header, in the source and back.
    const topRow = await rows(window).evaluateAll((items, scrollTop) => {
      const shown = items.map((item) => ({ line: Number((item as HTMLElement).dataset['srcLine']), top: parseFloat((item as HTMLElement).style.top) }));
      return shown.filter((entry) => entry.top >= scrollTop).sort((a, b) => a.top - b.top)[1]!.line;
    }, top);
    await window.keyboard.press('ControlOrMeta+u');
    await expect(window.getByTestId('status-view')).toHaveText('Source');
    await expect(shownDocument(window).locator('.cm-line', { hasText: new RegExp(`^ context ${topRow - 4}$`) })).toBeVisible();
    await window.keyboard.press('ControlOrMeta+u');
    await expect(window.getByTestId('status-view')).toHaveText('Diff');
    await expect(row(window, topRow)).toBeInViewport();
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('Ctrl+F finds in the diff: counts the matches in the source and highlights them on their rows (#124)', async () => {
  const { home, files } = setUp(['change.diff']);
  const { window, close } = await launchApp(['--', files['change.diff']!], { home });
  const highlights = () => window.evaluate(() => ({ all: CSS.highlights.get('galeo-find')?.size ?? 0, current: CSS.highlights.get('galeo-find-current')?.size ?? 0 }));
  try {
    await expect(row(window, 1)).toBeVisible();
    await table(window).focus();
    await window.keyboard.press('ControlOrMeta+f');
    await window.keyboard.type('two');
    await expect(window.locator('.find-bar [role="status"]')).toHaveText('1 of 2');
    // "two" and "TWO": both on rows, the first current.
    await expect.poll(highlights).toEqual({ all: 2, current: 1 });
    await window.keyboard.press('Enter');
    await expect(window.locator('.find-bar [role="status"]')).toHaveText('2 of 2');
    await window.keyboard.press('Escape');
    await expect.poll(highlights).toEqual({ all: 0, current: 0 });
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('the outline lists the commit and its files, follows the reading, and goes to a file (#124)', async () => {
  const file = (name: string) => [`diff --git a/${name} b/${name}`, `--- a/${name}`, `+++ b/${name}`, '@@ -1,60 +1,60 @@', ...Array.from({ length: 60 }, (_, n) => ` ${name} ${n + 1}`)].join('\n');
  const patch = ['From 0123456789abcdef0123456789abcdef01234567 Mon Sep 17 00:00:00 2001', 'From: Tester <t@example.com>', 'Subject: [PATCH] Touch three files', '', '---', file('one.txt'), file('two.txt'), file('three.txt'), ''].join('\n');
  const { home, files } = setUp(['change.patch'], { 'three.patch': patch });
  const { window, close } = await launchApp(['--', files['three.patch']!, files['change.patch']!], { home });
  const outline = window.getByRole('navigation', { name: 'Outline' });
  const entries = outline.getByRole('list').first().getByRole('button');
  const current = outline.locator('[aria-current="location"]');
  try {
    await window.getByRole('tab').first().click();
    await expect(row(window, 1)).toBeVisible();
    await window.keyboard.press('ControlOrMeta+Shift+O');
    await expect(entries).toHaveText(['Touch three files', 'one.txt', 'two.txt', 'three.txt']);
    await expect(current).toHaveText('Touch three files');
    await entries.nth(2).click();
    await expect(current).toHaveText('two.txt');
    // Its header row (line 70) at the top of the view.
    expect(await shownDocument(window).evaluate((element) => element.scrollTop)).toBe(69 * 22);
    await table(window).focus();
    for (let line = 0; line < 70; line++) await window.keyboard.press('ArrowDown');
    await expect(current).toHaveText('three.txt');
    // A patch from git with several files: every one, with its status.
    await window.getByRole('tab').nth(1).click();
    await expect(entries).toHaveText(['Change several files', 'a.txt', 'added.md (new)', 'deleted.txt (deleted)', 'img.bin (binary)', 'old-name.md → new-name.md (renamed)']);
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('coming back to a patch that changed marks its changed rows, and F7 walks them (#124)', async () => {
  const before = 'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,3 +1,3 @@\n one\n-two\n+TWO\n three\n';
  const { home, files } = setUp([], { 'fix.diff': before, 'notes.txt': 'notes\n' });
  const { window, close } = await launchApp(['--', files['fix.diff']!, files['notes.txt']!], { home });
  const tab = (name: string) => window.getByRole('tab', { name: new RegExp(`^${name}`) });
  try {
    await tab('fix.diff').click();
    await expect(row(window, 1)).toBeVisible();
    await tab('notes.txt').click();
    saveFile(files['fix.diff']!, before.replace('+TWO', '+2'));
    await expect(tab('fix.diff')).toHaveAccessibleName(/changed on disk/);
    await tab('fix.diff').click();
    const marked = shownDocument(window).locator('.galeo-diff-body .galeo-changed');
    await expect(marked).toHaveCount(1);
    expect(await cells(window, 7)).toEqual(['', '2', '+', '2']);
    await expect(row(window, 7)).toHaveClass(/galeo-changed/);
    await expect(row(window, 7)).toHaveAttribute('aria-description', 'changed');
    await expect(window.getByTestId('status-changes')).toHaveText('1 change');
    await window.keyboard.press('F7');
    await expect(window.getByTestId('status-message')).toHaveText('Change 1 of 1');
    await expect(table(window)).toBeFocused();
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('a .patch with no file in it opens as source, with no banner (#124)', async () => {
  const { home, files } = setUp([], { 'notes.patch': 'Just some notes about a change.\n--- not a header\n' });
  const { window, close } = await launchApp(['--', files['notes.patch']!], { home });
  try {
    await expect(shownDocument(window).locator('.cm-editor')).toBeVisible();
    await expect(window.getByTestId('status-view')).toHaveText('Source');
    await expect(banner(window)).toHaveCount(0);
  } finally {
    await close();
    removeTempHome(home);
  }
});
