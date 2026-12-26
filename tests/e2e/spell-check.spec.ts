import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { pressInMain } from '../helpers/keys';
import { execSync } from 'node:child_process';
import { appDirs, launchApp, removeTempHome, tempHome } from '../helpers/launch';
import { saveFile } from '../helpers/save';

// Spell check in edit mode (#52): off by default; on, misspelt words get suggestions and Add to
// dictionary above the document menu, with nothing downloaded. On Linux the suggestions come from the
// dictionary galeo ships: an Electron update that wants another dictionary file fails the first test.

const shownDocument = (window: Page) => window.locator('[data-testid="tab-panel"][data-active="true"] [data-testid="document"]');
const editor = (window: Page) => shownDocument(window).locator('.cm-content');
const answer = (app: ElectronApplication, choice: string) => app.evaluate((_electron, value) => void (process.env['GALEO_TEST_MENU_CHOICE'] = value), choice);
const menus = (app: ElectronApplication) => app.evaluate(() => ((globalThis as { __galeoMenus?: { label: string }[][] }).__galeoMenus ?? []).map((menu) => menu.map((item) => item.label)));

function home({ spell }: { spell?: true } = {}) {
  const dir = tempHome();
  const settings = path.join(appDirs(dir).config, 'settings.json');
  mkdirSync(path.dirname(settings), { recursive: true });
  saveFile(settings, spell ? '{"schemaVersion":1,"spellCheck":true}' : '{"schemaVersion":1}');
  const file = path.join(dir, 'draft.md');
  writeFileSync(file, 'I recieve mail\n');
  return { dir, file };
}

/**
 * Chromium checks text when the editor is idle: right-click again only after a pause. On the Windows
 * runners a test's first launch can mark nothing at all, however long it waits, while its retry marks
 * at once; Platforms tries each test twice, so it shows there as flaky.
 */
const IDLE_CHECK = { timeout: 20_000, intervals: [2_000] };
// A test waits on up to three such checks, more than the default test timeout under load.
test.describe.configure({ timeout: 90_000 });

/** Right-clicks the middle of `word` in the editor, as a reader would. */
async function rightClickWord(window: Page, word: string) {
  const point = await editor(window).evaluate((element, wanted) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.textContent!.indexOf(wanted);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at + 1);
      range.setEnd(node, at + 2);
      const box = range.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }
    return null;
  }, word);
  if (!point) throw new Error(`${word} isn't in the editor`);
  await window.mouse.click(point.x, point.y, { button: 'right' });
}

/**
 * The menu a right-click on `word` shows. It comes from main a moment after the click (Chromium's
 * menu event, then the page's ask): wait for it, so a read never sees the menu before and an answer
 * set next never reaches it.
 */
async function menuFor(app: ElectronApplication, window: Page, word: string) {
  const before = (await menus(app)).length;
  await rightClickWord(window, word);
  await expect.poll(async () => (await menus(app)).length).toBeGreaterThan(before);
  return (await menus(app)).at(-1);
}

async function startEditing(app: ElectronApplication, window: Page, text = 'I recieve mail') {
  await expect(shownDocument(window).locator('p')).toHaveText(text);
  await pressInMain(app, window, 'E');
  await expect(editor(window)).toBeFocused();
}

/**
 * The menu a right-click on `word` shows after a word is typed at the end, as a reader would: Chromium
 * checks an editor's text once a word is typed and ended with a space, and a system checker still
 * starting (macOS, Windows) marks nothing until the next one.
 */
async function menuAfterTyping(app: ElectronApplication, window: Page, word: string) {
  await window.keyboard.press('ControlOrMeta+End');
  await window.keyboard.type(' go ');
  return menuFor(app, window, word);
}

test("with spell check on, a misspelt word's menu offers suggestions first, and the one chosen replaces it", async () => {
  const { dir, file } = home({ spell: true });
  const { app, window, close } = await launchApp(['--', file], { home: dir, env: { GALEO_TEST_MENU_CHOICE: 'none' } });
  try {
    await startEditing(app, window);
    await expect(editor(window)).toHaveAttribute('spellcheck', 'true');
    // Chromium checks the text once it's idle: retry until the word is marked.
    await expect.poll(async () => (await menuAfterTyping(app, window, 'recieve'))?.[0], IDLE_CHECK).toBe('receive');
    expect((await menus(app)).at(-1)).toEqual(expect.arrayContaining(['Add to dictionary', 'Back', 'Save', 'Copy path']));

    await answer(app, 'spelling-0');
    await menuFor(app, window, 'recieve');
    await expect(editor(window)).toHaveText(/^I receive mail/);
    await window.keyboard.press('ControlOrMeta+s');
    await expect.poll(() => readFileSync(file, 'utf8')).toMatch(/^I receive mail\n( go )+$/);
  } finally {
    await close();
    removeTempHome(dir);
  }
});

test('Add to dictionary stops marking the word', async () => {
  const { dir, file } = home({ spell: true });
  writeFileSync(file, 'I recieve tehre mail\n');
  const { app, window, close } = await launchApp(['--', file], { home: dir, env: { GALEO_TEST_MENU_CHOICE: 'none' } });
  try {
    await startEditing(app, window, 'I recieve tehre mail');
    await expect.poll(async () => (await menuAfterTyping(app, window, 'tehre'))?.includes('Add to dictionary'), IDLE_CHECK).toBe(true);
    await answer(app, 'learn');
    expect(await menuFor(app, window, 'tehre')).toContain('Add to dictionary');
    await answer(app, 'none');
    await expect.poll(async () => (await menuAfterTyping(app, window, 'tehre'))?.[0], IDLE_CHECK).toBe('Back');
    await window.keyboard.press('ControlOrMeta+s');
    await expect.poll(() => readFileSync(file, 'utf8')).toContain(' go ');
  } finally {
    await close();
    removeTempHome(dir);
  }
});

test("spell check is off by default: the editor isn't checked and its menu is the usual one", async () => {
  const { dir, file } = home();
  const { app, window, close } = await launchApp(['--', file], { home: dir, env: { GALEO_TEST_MENU_CHOICE: 'none' } });
  try {
    await startEditing(app, window);
    await expect(editor(window)).toHaveAttribute('spellcheck', 'false');
    expect((await menuFor(app, window, 'recieve'))?.[0]).toBe('Back');
  } finally {
    await close();
    removeTempHome(dir);
  }
});

test('with spell check on, only the editor is checked: not the page while reading, not the find field', async () => {
  const { dir, file } = home({ spell: true });
  const { window, close } = await launchApp(['--', file], { home: dir });
  try {
    await expect(shownDocument(window).locator('p')).toHaveText('I recieve mail');
    await window.keyboard.press('ControlOrMeta+F');
    const field = window.getByRole('searchbox', { name: 'Find in document' });
    await expect(field).toBeFocused();
    expect(await field.evaluate((element) => (element as HTMLInputElement).spellcheck)).toBe(false);
    await window.keyboard.press('Escape');
    // The source view while reading: shown, not checked.
    await window.keyboard.press('ControlOrMeta+U');
    await expect(editor(window)).toHaveAttribute('spellcheck', 'false');
  } finally {
    await close();
    removeTempHome(dir);
  }
});

const REMEDIES = ['same languages again', 'none, then languages', 'off, then on', 'reload the page'] as const;
for (const slot of [1, 2, 3]) test(`diag spelling ${slot}`, async () => {
  test.setTimeout(900_000);
  for (let launch = 1; launch <= 7; launch++) {
    const { dir, file } = home({ spell: true });
    const { app, window, close } = await launchApp(['--', file], { home: dir, env: { GALEO_TEST_MENU_CHOICE: 'none' } });
    try {
      await startEditing(app, window);
      const marks = async (ms: number) => {
        const start = Date.now();
        while (Date.now() - start < ms) {
          if ((await menuAfterTyping(app, window, 'recieve'))?.includes('Add to dictionary')) return Date.now() - start;
          await window.waitForTimeout(700);
        }
        return null;
      };
      const say = (what: string) => console.log(`DIAG ${slot}.${launch} ${what}`);
      const log = () => app.evaluate(({ session, app: a }) => `${JSON.stringify((globalThis as { __spell?: string[] }).__spell)} langs=${session.defaultSession.getSpellCheckerLanguages().join()} on=${session.defaultSession.isSpellCheckerEnabled()} pref=${a.getPreferredSystemLanguages().join()} en=${session.defaultSession.availableSpellCheckerLanguages.filter((l) => l.startsWith('en')).join()} now=${Math.round(performance.now())}`);
      const first = await marks(8000);
      say(`first: ${first === null ? 'NOTHING' : `${first} ms`}`);
      say(await log());
      if (first !== null) continue;
      if (process.platform === 'win32') say(`hosts: ${execSync('tasklist', { encoding: 'utf8' }).split('\n').filter((l) => /spell/i.test(l)).join('|') || 'none'}`);
      for (const remedy of REMEDIES) {
        if (remedy === 'reload the page') { await window.reload(); await window.waitForTimeout(1500); if (!(await editor(window).isVisible())) await pressInMain(app, window, 'E'); await window.waitForTimeout(500); }
        else await app.evaluate(async ({ session }, how) => {
          const s = session.defaultSession; const langs = s.getSpellCheckerLanguages();
          if (how === 'none, then languages') { s.setSpellCheckerLanguages([]); await new Promise((r) => setTimeout(r, 200)); }
          if (how === 'off, then on') { s.setSpellCheckerEnabled(false); await new Promise((r) => setTimeout(r, 200)); s.setSpellCheckerEnabled(true); return; }
          s.setSpellCheckerLanguages(langs);
        }, remedy);
        const after = await marks(5000).catch((e: Error) => `error ${e.message.slice(0, 80)}`);
        say(`${remedy}: ${after ?? 'nothing'}`);
        if (after !== null) break;
      }
      say(await log());
    } finally {
      await close();
      removeTempHome(dir);
    }
  }
});
