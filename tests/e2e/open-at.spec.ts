import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchApp, launchSecond, removeTempHome, tempHome } from '../helpers/launch';

const shownDocument = (window: Page) => window.locator('[data-testid="tab-panel"][data-active="true"] [data-testid="document"]');

// A plan whose step N is on line 1 + 2N, under "## Part K" headings every 50 steps.
const steps = Array.from({ length: 200 }, (_, n) => `Step ${n + 1}.`);
const PLAN = `# Plan\n\n${steps.map((step, n) => (n % 50 === 0 && n > 0 ? `## Part ${n / 50 + 1}\n\n${step}` : step)).join('\n\n')}\n`;
const lineOfStep = (step: number) => PLAN.split('\n').indexOf(`Step ${step}.`) + 1;
const CODE = Array.from({ length: 300 }, (_, n) => `export const value${n + 1} = ${n + 1};`).join('\n');

function setUp() {
  const home = tempHome();
  const folder = path.join(home, 'files');
  mkdirSync(folder);
  const plan = path.join(folder, 'plan.md');
  const code = path.join(folder, 'app.ts');
  const odd = path.join(folder, 'notes:3');
  writeFileSync(plan, PLAN);
  writeFileSync(code, CODE);
  // NTFS keeps a `:` for streams: `notes:3` would be a stream of `notes`, not a file.
  if (process.platform !== 'win32') writeFileSync(odd, 'a file named with a colon\n');
  writeFileSync(path.join(folder, 'notes'), 'the other file\n');
  return { home, folder, plan, code, odd };
}

/** The rendered block holding source line `line` sits at the top of the view. */
async function blockAtTop(window: Page, line: number) {
  const document = shownDocument(window);
  await expect.poll(() =>
    document.evaluate((host) => {
      const blocks = [...host.shadowRoot!.querySelectorAll<HTMLElement>('[data-src-line]')];
      const top = host.getBoundingClientRect().top;
      const first = blocks.find((block) => block.getBoundingClientRect().bottom > top + 1);
      return first ? Number(first.dataset['srcLine']) : null;
    }),
  ).toBe(line);
}

const activeLine = (window: Page) => shownDocument(window).locator('.cm-lineNumbers .cm-activeLineGutter');

test('galeo plan.md:LINE opens the rendered view at the block holding the line, and app.ts:LINE:COL the source at that line (#88)', async () => {
  const { home, plan, code } = setUp();
  const { window, close } = await launchApp(['--', `${plan}:${lineOfStep(120)}`, `${code}:150:7`], { home });
  try {
    await expect(window.getByRole('tab')).toHaveCount(2);
    await expect(window.getByRole('tab', { name: /^plan\.md/ })).toHaveAttribute('aria-selected', 'true');
    await blockAtTop(window, lineOfStep(120));
    await window.getByRole('tab', { name: /^app\.ts/ }).click();
    await expect(shownDocument(window).locator('.cm-line', { hasText: 'export const value150 = 150;' })).toBeInViewport();
    await expect(shownDocument(window).locator('.cm-line', { hasText: 'export const value100 = 100;' })).not.toBeInViewport();
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('forwarded to a running galeo, a place moves a tab already open, :LINE:COL puts the caret on that line, and #heading lands on the heading (#88)', async () => {
  const { home, plan, code } = setUp();
  const { window, close } = await launchApp(['--', plan], { home });
  try {
    expect(launchSecond(home, ['--', `${code}:150:7`]).status).toBe(0);
    await expect(activeLine(window)).toHaveText('150');
    await window.getByRole('tab', { name: /^plan\.md/ }).click();
    await expect(shownDocument(window).locator('article h1')).toBeVisible();
    expect(launchSecond(home, ['--', `${plan}:${lineOfStep(80)}`]).status).toBe(0);
    await blockAtTop(window, lineOfStep(80));
    await expect(window.getByRole('tab')).toHaveCount(2);
    expect(launchSecond(home, ['--', `${plan}#part-4`]).status).toBe(0);
    // Landed as a link lands: the heading near the top, marked for a moment.
    await expect(shownDocument(window).locator('h2', { hasText: 'Part 4' })).toBeInViewport();
    await expect(shownDocument(window).locator('h2', { hasText: 'Part 3' })).not.toBeInViewport();
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('a file really named "notes:3" opens as itself (#88)', async () => {
  test.skip(process.platform === 'win32', 'NTFS reserves ":" in file names');
  const { home, odd } = setUp();
  const { window, close } = await launchApp(['--', odd], { home });
  try {
    await expect(window.getByRole('tab', { name: /^notes:3/ })).toBeVisible();
    await expect(shownDocument(window)).toContainText('a file named with a colon');
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('a place works with --new-window (#88)', async () => {
  const { home, plan } = setUp();
  const { app, window, close } = await launchApp(['--', plan], { home });
  try {
    await expect(window.getByRole('tab', { name: /^plan\.md/ })).toBeVisible();
    expect(launchSecond(home, ['--new-window', '--', `${plan}:${lineOfStep(150)}`]).status).toBe(0);
    await expect.poll(() => app.windows().length).toBe(2);
    const second = app.windows().find((page) => page !== window)!;
    await expect(second.getByRole('tab', { name: /^plan\.md/ })).toBeVisible();
    await blockAtTop(second, lineOfStep(150));
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('a place works with --profile, in the profile it starts (#88)', async () => {
  const { home, plan } = setUp();
  const { app, window, close } = await launchApp(['--', plan], { home });
  try {
    await expect(window.getByRole('tab')).toHaveCount(1);
    const opened = app.waitForEvent('window');
    expect(launchSecond(home, ['--profile', 'Spare', '--', `${plan}:${lineOfStep(150)}`]).status).toBe(0);
    const spare = await opened;
    await expect(spare.getByRole('tab', { name: /^plan\.md/ })).toBeVisible();
    await blockAtTop(spare, lineOfStep(150));
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('Ctrl+G goes to a line in the rendered and the source view; Esc closes it (#88)', async () => {
  const { home, plan } = setUp();
  const { window, close } = await launchApp(['--', plan], { home });
  try {
    await expect(shownDocument(window).locator('article h1')).toBeVisible();
    await window.keyboard.press('Control+G'); // portable: Ctrl+G is Control on macOS too
    const field = window.getByRole('textbox', { name: /^Go to line, 1 to \d+$/ });
    await expect(field).toBeFocused();
    await field.fill(String(lineOfStep(120)));
    await field.press('Enter');
    await expect(field).toBeHidden();
    await blockAtTop(window, lineOfStep(120));

    await window.keyboard.press('ControlOrMeta+U');
    await expect(shownDocument(window).locator('.cm-editor')).toBeVisible();
    await window.keyboard.press('Control+G'); // portable: Ctrl+G is Control on macOS too
    await field.fill(String(lineOfStep(30)));
    await field.press('Enter');
    await expect(activeLine(window)).toHaveText(String(lineOfStep(30)));
    await expect(shownDocument(window).locator('.cm-line', { hasText: 'Step 30.' })).toBeInViewport();

    await window.keyboard.press('Control+G'); // portable: Ctrl+G is Control on macOS too
    await expect(field).toBeFocused();
    await field.press('Escape');
    await expect(field).toBeHidden();
  } finally {
    await close();
    removeTempHome(home);
  }
});
