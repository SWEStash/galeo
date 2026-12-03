import AxeBuilder from '@axe-core/playwright';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { pressInMain } from '../helpers/keys';
import { killApp, launchApp, tempHome, removeTempHome } from '../helpers/launch';
import { saveFile } from '../helpers/save';

// axe on the surfaces the other suites don't check, in both colour schemes. The tab bar,
// palette, quick open, find bar, outline, settings, status bar, profile menu and dialogs, empty
// window and About are checked where they are tested.

const fixture = (name: string) => path.resolve(import.meta.dirname, '../fixtures/docs', name);
const shownPanel = (window: Page) => window.locator('[data-testid="tab-panel"][data-active="true"]');
const SCHEMES = ['light', 'dark'] as const;

async function violations(window: Page, selector: string) {
  const results = await new AxeBuilder({ page: window }).setLegacyMode(true).include(selector).analyze();
  return results.violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`);
}

function setScheme(app: ElectronApplication, scheme: (typeof SCHEMES)[number]) {
  return app.evaluate(({ nativeTheme }, value) => (nativeTheme.themeSource = value), scheme);
}

for (const scheme of SCHEMES) {
  test.describe(`${scheme} scheme`, () => {
    test('rendered documents: prose, GFM, code, math and diagrams', async () => {
      const { app, window, close } = await launchApp(['--', fixture('gfm.md'), fixture('math.md'), fixture('mermaid.md'), fixture('basic.md')]);
      try {
        await setScheme(app, scheme);
        for (const name of [/gfm\.md/, /math\.md/, /mermaid\.md/, /basic\.md/]) {
          await window.getByRole('tab', { name }).click();
          await expect(shownPanel(window).getByTestId('document').locator('article > *').first()).toBeVisible();
          for (const diagram of await shownPanel(window).locator('.galeo-diagram').all()) {
            await diagram.scrollIntoViewIfNeeded();
            await expect(diagram).not.toHaveAttribute('data-state', 'pending');
          }
          expect(await violations(window, '[data-testid="tab-panel"][data-active="true"]'), String(name)).toEqual([]);
        }
      } finally {
        await close();
      }
    });

    test('source and log views', async () => {
      const { app, window, close } = await launchApp(['--', fixture('sample.log'), fixture('basic.md')]);
      try {
        await setScheme(app, scheme);
        await window.getByRole('tab', { name: /sample\.log/ }).click();
        await expect(shownPanel(window).getByTestId('document').locator('.cm-editor')).toBeVisible();
        expect(await violations(window, '[data-testid="tab-panel"][data-active="true"]'), 'log').toEqual([]);
        await window.getByRole('tab', { name: /basic\.md/ }).click();
        // The woken tab takes its keys once its document is in.
        await expect(shownPanel(window).getByTestId('document').locator('article h1')).toBeVisible();
        await window.keyboard.press('ControlOrMeta+U');
        await expect(shownPanel(window).getByTestId('document').locator('.cm-editor')).toBeVisible();
        expect(await violations(window, '[data-testid="tab-panel"][data-active="true"]'), 'source').toEqual([]);
      } finally {
        await close();
      }
    });

    test('the diff view, its file header kept on top and a found match (#124)', async () => {
      const patch = path.resolve(import.meta.dirname, '../fixtures/diff/change.patch');
      const { app, window, close } = await launchApp(['--', patch]);
      try {
        await setScheme(app, scheme);
        const document = shownPanel(window).getByTestId('document');
        await expect(document.locator('.galeo-diff-commit')).toBeVisible();
        await document.evaluate((element) => (element.scrollTop = 22 * 22));
        await expect(document.locator('.galeo-diff-sticky .galeo-diff-row')).toBeVisible();
        await window.keyboard.press('ControlOrMeta+F');
        await shownPanel(window).getByRole('searchbox', { name: 'Find in document' }).fill('two');
        expect(await violations(window, '[data-testid="tab-panel"][data-active="true"]'), 'diff').toEqual([]);
      } finally {
        await close();
      }
    });

    test('the outline, the find bar and go to line, with their close buttons (#70, #88)', async () => {
      const { app, window, close } = await launchApp(['--', fixture('basic.md')]);
      try {
        await setScheme(app, scheme);
        await expect(shownPanel(window).getByTestId('document').locator('article h1')).toBeVisible();
        await window.keyboard.press('ControlOrMeta+Shift+O');
        await expect(shownPanel(window).getByRole('button', { name: 'Close outline (Ctrl+Shift+O)' })).toBeVisible();
        await window.keyboard.press('ControlOrMeta+F');
        await shownPanel(window).getByRole('searchbox', { name: 'Find in document' }).fill('the');
        await expect(shownPanel(window).getByRole('button', { name: 'Close find (Esc)' })).toBeVisible();
        expect(await violations(window, '[data-testid="outline"]'), 'outline').toEqual([]);
        expect(await violations(window, '.find-bar'), 'find bar').toEqual([]);
        // Go to line takes the find bar's place (#88).
        await window.keyboard.press('Control+G'); // portable: Ctrl+G is Control on macOS too
        await expect(shownPanel(window).getByRole('button', { name: 'Close go to line (Esc)' })).toBeVisible();
        expect(await violations(window, '.find-bar'), 'go to line').toEqual([]);
      } finally {
        await close();
      }
    });

    test('the JSON tree', async () => {
      const dir = tempHome();
      const file = path.join(dir, 'data.json');
      writeFileSync(file, JSON.stringify({ name: 'galeo', count: 2, ok: true, none: null, list: [1, 'two'] }));
      const { app, window, close } = await launchApp(['--', file]);
      try {
        await setScheme(app, scheme);
        await expect(shownPanel(window).locator('.galeo-json-key').first()).toBeVisible();
        expect(await violations(window, '[data-testid="tab-panel"][data-active="true"]')).toEqual([]);
      } finally {
        await close();
        removeTempHome(dir);
      }
    });

    test('document states and banners', async () => {
      const dir = mkdtempSync(path.join(tmpdir(), 'galeo-a11y-'));
      const big = path.join(dir, 'big.md');
      writeFileSync(big, `# Big\n\n${'A line of an oversized plan.\n'.repeat(200_000)}`);
      const slow = path.join(dir, 'slow.md');
      writeFileSync(slow, Array.from({ length: 2000 }, (_, level) => `${'  '.repeat(level)}- item`).join('\n'));
      const { app, window, close } = await launchApp(['--', path.join(dir, 'gone.md'), big, slow, fixture('latin1.txt')]);
      try {
        await setScheme(app, scheme);
        const check = async (name: RegExp, ready: string) => {
          await window.getByRole('tab', { name }).click();
          await expect(shownPanel(window).locator(ready)).toBeVisible({ timeout: 20_000 });
          expect(await violations(window, '[data-testid="tab-panel"][data-active="true"]'), String(name)).toEqual([]);
        };
        await check(/gone\.md/, '[data-testid="document-state"]');
        await check(/big\.md/, '[data-banner="too-large"]');
        await check(/slow\.md/, '[data-banner="render-slow"]');
        await check(/latin1\.txt/, '[data-banner="encoding"]');
      } finally {
        await close();
        rmSync(dir, { recursive: true, force: true });
      }
    });

    test('editing: the editor, split, a refused save, the disk bar and the unsaved question', async () => {
      const dir = tempHome();
      const file = path.join(dir, 'draft.md');
      writeFileSync(file, '# Draft\n');
      const { app, window } = await launchApp(['--', file]);
      try {
        await setScheme(app, scheme);
        const panel = '[data-testid="tab-panel"][data-active="true"]';
        await expect(shownPanel(window).locator('h1')).toHaveText('Draft');
        await pressInMain(app, window, 'E');
        await expect(shownPanel(window).locator('.cm-content')).toBeFocused();
        await window.keyboard.press('ControlOrMeta+End');
        await window.keyboard.type('More.');
        await expect(window.locator('.tab-indicator[data-indicator="unsaved changes"]')).toBeAttached();
        expect(await violations(window, panel), 'editor').toEqual([]);
        expect(await violations(window, '.tab-bar'), 'tab bar').toEqual([]);

        await window.keyboard.press('ControlOrMeta+Backslash');
        await expect(shownPanel(window).locator('h1')).toBeVisible();
        expect(await violations(window, panel), 'split').toEqual([]);
        await window.keyboard.press('ControlOrMeta+Backslash');

        if (process.platform !== 'win32' && process.getuid?.() !== 0) {
          chmodSync(file, 0o444);
          await window.keyboard.press('ControlOrMeta+s');
          await expect(window.getByTestId('status-message')).toHaveText('Not saved: no permission to write this file');
          expect(await violations(window, '.status-bar'), 'refused save').toEqual([]);
          chmodSync(file, 0o644);
        }

        saveFile(file, '# Theirs\n');
        await expect(window.locator('[data-banner="disk-changed"]')).toBeVisible();
        expect(await violations(window, panel), 'changed on disk').toEqual([]);
        await window.locator('[data-banner="disk-changed"]').getByRole('button', { name: 'Keep mine' }).click();
        rmSync(file);
        await expect(window.locator('[data-banner="disk-deleted"]')).toBeVisible();
        expect(await violations(window, panel), 'deleted on disk').toEqual([]);

        await pressInMain(app, window, 'W');
        await expect(window.getByRole('alertdialog')).toBeVisible();
        expect(await violations(window, '[role="alertdialog"]'), 'unsaved question').toEqual([]);
      } finally {
        killApp(app);
        removeTempHome(dir);
      }
    });

    test('an MDX syntax error', async () => {
      const dir = tempHome();
      const file = path.join(dir, 'broken.mdx');
      writeFileSync(file, '# Broken\n\nA stray <3 here.\n');
      const { app, window, close } = await launchApp(['--', file]);
      try {
        await setScheme(app, scheme);
        await expect(window.locator('[data-banner="syntax-error"]')).toBeVisible();
        expect(await violations(window, '[data-testid="tab-panel"][data-active="true"]')).toEqual([]);
      } finally {
        await close();
        removeTempHome(dir);
      }
    });

    test('the sandbox unavailable window', async () => {
      const { app, window, close } = await launchApp(['--no-sandbox', '--galeo-sandbox-unavailable=apparmor-userns']);
      try {
        await setScheme(app, scheme);
        await expect(window.getByRole('button').first()).toBeVisible();
        expect(await violations(window, 'body')).toEqual([]);
      } finally {
        await close();
      }
    });
  });
}
