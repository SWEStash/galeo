import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import { shortenTarget } from '../../src/shared/shorten';
import { appDirs, launchApp, removeTempHome, tempHome } from '../helpers/launch';
import { pressInMain } from '../helpers/keys';
import { saveFile } from '../helpers/save';

const index = path.resolve(import.meta.dirname, '../fixtures/docs/links/index.md');
const env = { GALEO_TEST_EXTERNAL: 'record', GALEO_TEST_BURST_ANSWER: 'block' };

const opened = (app: ElectronApplication) =>
  app.evaluate(() => (globalThis as { __galeoOpenedExternal?: string[] }).__galeoOpenedExternal ?? []);

/** The mark's class itself, not the `galeo-landed-fading` that follows it. */
const LANDED = /(^|\s)galeo-landed(\s|$)/;
const heading = (window: Page) => window.getByTestId('document').locator('h1');

test('follows a local link in the same tab, and goes back and forward with Alt+←/→', async () => {
  const { window, close } = await launchApp(['--', index], { env });
  try {
    await expect(heading(window)).toHaveText('Links index');
    await window.getByTestId('document').getByRole('link', { name: 'Other document' }).click();
    await expect(heading(window)).toHaveText('Other document');
    await window.keyboard.press('Alt+ArrowLeft');
    await expect(heading(window)).toHaveText('Links index');
    await window.keyboard.press('Alt+ArrowRight');
    await expect(heading(window)).toHaveText('Other document');
    expect(new URL(window.url()).pathname).toBe('/index.html');
  } finally {
    await close();
  }
});

test('follows reference-style and raw HTML links, landing on the linked section', async () => {
  const { window, close } = await launchApp(['--', index], { env });
  try {
    const document = window.getByTestId('document');
    await document.getByRole('link', { name: 'By reference' }).click();
    await expect(heading(window)).toHaveText('Other document');
    await window.keyboard.press('Alt+ArrowLeft');
    await document.getByRole('link', { name: 'Raw HTML link to a section' }).click();
    await expect(document.locator('h2', { hasText: 'Details' })).toBeInViewport();
  } finally {
    await close();
  }
});

test('an anchor link scrolls within the document, and back returns to the top', async () => {
  const { window, close } = await launchApp(['--', index], { env });
  try {
    const document = window.getByTestId('document');
    const target = document.locator('h2', { hasText: 'Far section' });
    await expect(target).not.toBeInViewport();
    await document.getByRole('link', { name: 'A section further down' }).click();
    await expect(target).toBeInViewport();
    await window.keyboard.press('Alt+ArrowLeft');
    await expect(heading(window)).toBeInViewport();
  } finally {
    await close();
  }
});

test('a link opened in a new tab lands on its heading, there and within the document (#57)', async () => {
  const { window, close } = await launchApp(['--', index], { env });
  try {
    const document = window.getByTestId('document');
    const tabs = window.getByRole('tab');
    await document.getByRole('link', { name: 'Raw HTML link to a section' }).click({ button: 'middle' });
    await expect(tabs).toHaveCount(2);
    await tabs.filter({ hasText: 'other.md' }).click();
    await expect(document.locator('h2', { hasText: 'Details' })).toBeInViewport();
    await tabs.filter({ hasText: 'index.md' }).click();
    await document.getByRole('link', { name: 'A section further down' }).click({ button: 'middle' });
    await expect(tabs).toHaveCount(3);
    await tabs.nth(1).click();
    // Both index.md tabs stay rendered: the shown one is the new tab.
    await expect(window.getByTestId('document').filter({ visible: true }).locator('h2', { hasText: 'Far section' })).toBeInViewport();
  } finally {
    await close();
  }
});

/** How far an element sits below the top of the shown document view, as a share of the view's height. */
function shareFromTop(window: Page, text: string): Promise<number> {
  return window.getByTestId('document').filter({ visible: true }).evaluate((view, wanted) => {
    const heading = [...view.shadowRoot!.querySelectorAll('h1, h2, h3, h4, h5, h6')].find((each) => each.textContent?.includes(wanted))!;
    return (heading.getBoundingClientRect().top - view.getBoundingClientRect().top) / view.clientHeight;
  }, text);
}

test('a link lands its heading below the top of the view, marked for a moment, there and within the document (#75)', async () => {
  const { window, close } = await launchApp(['--', index], { env });
  try {
    const document = window.getByTestId('document');
    await expect(heading(window)).toHaveText('Links index');
    await window.keyboard.press('ControlOrMeta+Shift+O');
    const outline = window.getByRole('navigation', { name: 'Outline' });
    await expect(outline).toBeVisible();
    const current = outline.locator('[aria-current="location"]');
    for (const [link, name] of [
      ['Raw HTML link to a section', 'Details'],
      ['A section further down', 'Far section'],
    ] as const) {
      if (name === 'Far section') await window.keyboard.press('Alt+ArrowLeft');
      await document.getByRole('link', { name: link }).click();
      const target = document.locator('h2', { hasText: name });
      await expect(target).toHaveClass(LANDED);
      await expect.poll(() => shareFromTop(window, name)).toBeCloseTo(1 / 6, 1);
      await expect(current).toHaveText(name);
      await expect(target).not.toHaveClass(LANDED, { timeout: 3000 });
    }
  } finally {
    await close();
  }
});

test('a link to a heading too near the end to land below the top still marks it (#75)', async () => {
  const dir = tempHome();
  const doc = path.join(dir, 'short.md');
  writeFileSync(doc, '# Short\n\n[To the end](#the-end)\n\n## The end\n\nLast words.\n');
  const { window, close } = await launchApp(['--', doc], { home: dir, env });
  try {
    const document = window.getByTestId('document');
    await document.getByRole('link', { name: 'To the end' }).click();
    await expect(document.locator('h2', { hasText: 'The end' })).toHaveClass(LANDED);
  } finally {
    await close();
    removeTempHome(dir);
  }
});

/** A row's background colour, and the size of the box it fills. */
function backgroundOf(row: Locator): Promise<{ colour: string; height: number }> {
  return row.evaluate((element) => ({ colour: getComputedStyle(element).backgroundColor, height: element.getBoundingClientRect().height }));
}

/** The mark's colour in the document's current scheme. */
function markColour(view: Locator): Promise<string> {
  return view.evaluate((host) => {
    const probe = document.createElement('div');
    probe.style.backgroundColor = 'var(--galeo-color-mark)';
    host.shadowRoot!.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  });
}

test('a link to the empty anchor that starts a table row marks the row, drawn, and the mark fades gradually (#79)', async () => {
  const { window, close } = await launchApp(['--', index], { env });
  try {
    const document = window.getByTestId('document');
    await document.getByRole('link', { name: 'Decision D-02' }).click();
    // D-02 is an even row, which has the tables' stripe: the mark shows over it.
    const row = document.locator('tr', { hasText: 'D-02' });
    const resting = (await backgroundOf(document.locator('tr', { hasText: 'D-04' }))).colour;
    const mark = await markColour(document);
    await expect(row).toHaveClass(LANDED);
    await expect(row).toBeInViewport();
    expect(await backgroundOf(row)).toEqual({ colour: mark, height: expect.any(Number) });
    expect((await backgroundOf(row)).height).toBeGreaterThan(0);
    await expect(row).not.toHaveClass(LANDED, { timeout: 3000 });
    // A fade, not a blink: a fifth of a second after the mark goes, it is still on its way out.
    await window.waitForTimeout(200);
    expect((await backgroundOf(row)).colour).not.toBe(mark);
    expect((await backgroundOf(row)).colour).not.toBe(resting);
    await expect.poll(async () => (await backgroundOf(row)).colour, { timeout: 3000 }).toBe(resting);
  } finally {
    await close();
  }
});

test('a middle-clicked link to a row in another file lands it and marks it once its tab is shown (#79)', async () => {
  const { window, close } = await launchApp(['--', index], { env });
  try {
    const tabs = window.getByRole('tab');
    await window.getByTestId('document').getByRole('link', { name: 'Question Q-01, over there' }).click({ button: 'middle' });
    await expect(tabs).toHaveCount(2);
    await tabs.filter({ hasText: 'other.md' }).click();
    const row = window.getByTestId('document').filter({ visible: true }).locator('tr', { hasText: 'Q-01' });
    await expect(row).toHaveClass(LANDED);
    await expect(row).toBeInViewport();
    expect((await backgroundOf(row)).colour).toBe(await markColour(window.getByTestId('document').filter({ visible: true })));
  } finally {
    await close();
  }
});

test('web and mail links go to the desktop, normalized, and never navigate the page', async () => {
  const { app, window, close } = await launchApp(['--', index], { env });
  try {
    const document = window.getByTestId('document');
    await document.getByRole('link', { name: 'Web' }).click();
    await expect.poll(() => opened(app)).toEqual(['https://example.org/page?x=1']);
    await window.waitForTimeout(1100);
    await document.getByRole('link', { name: 'Mail' }).click();
    await expect.poll(() => opened(app)).toEqual(['https://example.org/page?x=1', 'mailto:someone@example.org']);
    await expect(heading(window)).toHaveText('Links index');
  } finally {
    await close();
  }
});

test('the page cannot open a URL or file the document does not link to (SR-04, SR-12)', async () => {
  const { app, window: page, close } = await launchApp(['--', index], { env });
  try {
    await expect(heading(page)).toBeVisible();
    const results = await page.evaluate(async () => {
      const { tabs: [record] } = await window.galeo.tabs.snapshot();
      const follow = (href: string) => window.galeo.documents.followLink(record!.id, href, 'current');
      return [
        await follow('https://exfil.example/?secret=1'),
        await follow('/etc/passwd'),
        await follow('javascript:alert(1)'),
        await follow('https://example.org/page?x=2'),
      ];
    });
    expect(results).toEqual(Array(4).fill({ kind: 'refused', reason: 'not-in-document' }));
    expect(await opened(app)).toEqual([]);
    await expect(heading(page)).toHaveText('Links index');
  } finally {
    await close();
  }
});

test("the page cannot follow even the document's own links without the reader's input (T6)", async () => {
  const { app, window: page, close } = await launchApp(['--', index], { env });
  try {
    await expect(heading(page)).toBeVisible();
    // Long after any input, so no credit is left from the launch.
    await page.waitForTimeout(1100);
    const results = await page.evaluate(async () => {
      const { tabs: [record] } = await window.galeo.tabs.snapshot();
      const follow = (href: string, where: 'current' | 'background') => window.galeo.documents.followLink(record!.id, href, where);
      return [await follow('https://example.org/page?x=1', 'current'), await follow('mailto:someone@example.org', 'current')];
    });
    expect(results).toEqual(Array(2).fill({ kind: 'refused', reason: 'no-input' }));
    expect(await opened(app)).toEqual([]);
    // The reader's own click still follows it.
    await page.getByTestId('document').getByRole('link', { name: 'Mail' }).click();
    await expect.poll(() => opened(app)).toEqual(['mailto:someone@example.org']);
  } finally {
    await close();
  }
});

test('a burst of external opens is stopped once the user blocks it', async () => {
  const { app, window, close } = await launchApp(['--', index], { env });
  try {
    const document = window.getByTestId('document');
    const names = ['One', 'Two', 'Three'];
    for (const [index, name] of names.entries()) {
      await document.getByRole('link', { name }).click();
      // Space the opens more than the one-per-second limit apart, from when each happened.
      await expect.poll(async () => (await opened(app)).length).toBe(index + 1);
      await window.waitForTimeout(1050);
    }
    await document.getByRole('link', { name: 'Four' }).click();
    await expect(window.getByTestId('status-message')).toHaveText('Links from this document are blocked');
    expect(await opened(app)).toEqual(['https://one.example/', 'https://two.example/', 'https://three.example/']);
  } finally {
    await close();
  }
});

test('a link to a missing file opens it in the missing state', async () => {
  const { window, close } = await launchApp(['--', index], { env });
  try {
    await window.getByTestId('document').getByRole('link', { name: 'Missing file' }).click();
    await expect(window.getByTestId('document-state')).toHaveAttribute('data-state', 'missing');
  } finally {
    await close();
  }
});

test("a link to a file that doesn't exist is marked, and the mark follows the document", async () => {
  const dir = tempHome();
  const doc = path.join(dir, 'plan.md');
  writeFileSync(path.join(dir, 'here.md'), '# Here\n');
  writeFileSync(doc, '# Plan\n\nSee [here](here.md), [gone](gone.md) and [the web](https://example.com).\n');
  const { window, close } = await launchApp(['--', doc], { home: dir });
  try {
    const view = window.locator('[data-testid="tab-panel"][data-active="true"] [data-testid="document"]');
    await expect(view.locator('a.galeo-link-missing')).toHaveText(['gone']);
    await expect(view.locator('a.galeo-link-missing')).toHaveAttribute('aria-description', 'file not found');
    await expect(view.getByRole('link', { name: 'here' })).not.toHaveClass(/galeo-link-missing/);

    writeFileSync(path.join(dir, 'gone.md'), '# Back\n');
    saveFile(doc, '# Plan\n\nSee [here](here.md), [gone](gone.md) and [the web](https://example.com).\n\nMore.\n');
    await expect(view.locator('p').last()).toHaveText('More.');
    await expect(view.locator('a.galeo-link-missing')).toHaveCount(0);
  } finally {
    await close();
    removeTempHome(dir);
  }
});

const LONG = `https://example.org/${'deep/'.repeat(60)}report.html`;
const TARGETS = `# Targets

[Site](https://example.org/a "Its own title") then [File](sub/other%20one.md#part) then [Below](#targets) then [Long](${LONG})

Plain text.
`;

test('the status bar shows where a hovered or focused link leads, then the path again (#174)', async () => {
  const dir = tempHome();
  const file = path.join(dir, 'targets.md');
  writeFileSync(file, TARGETS);
  const { window, close } = await launchApp(['--', file], { env });
  try {
    const document = window.getByTestId('document');
    const target = window.getByTestId('link-target');
    const shownPath = window.getByTestId('status-path');
    const covered = () => shownPath.evaluate((element) => getComputedStyle(element).opacity);
    const link = (name: string) => document.getByRole('link', { name });
    await expect(target).toHaveCount(0);
    await link('Site').hover();
    await expect(target).toHaveText('https://example.org/a');
    expect(await covered()).toBe('0');
    await link('File').hover();
    await expect(target).toHaveText(shortenTarget(`${path.join(dir, 'sub', 'other one.md')}#part`));
    await link('Below').hover();
    await expect(target).toHaveText('#targets');
    await link('Long').hover();
    await expect(target).toHaveText(/^https:\/\/example\.org\/deep.*….*\/report\.html$/);
    const results = await new AxeBuilder({ page: window }).setLegacyMode(true).include('.status-bar').analyze();
    expect(results.violations).toEqual([]);
    await document.getByText('Plain text.').hover();
    await expect(target).toHaveCount(0);
    expect(await covered()).toBe('1');
    await expect(shownPath).toHaveText(file);

    // From the keyboard, until focus moves on; a click's focus doesn't hold it.
    await link('Site').focus();
    await window.keyboard.press('Tab');
    await expect(target).toHaveText(/other one\.md#part$/);
    await window.keyboard.press('Shift+Tab');
    await expect(target).toHaveText('https://example.org/a');
    await link('Below').click();
    await expect(target).toHaveText('#targets');
    await document.getByText('Plain text.').hover();
    await expect(target).toHaveCount(0);
  } finally {
    await close();
    removeTempHome(dir);
  }
});

test('with the status bar hidden, a link\'s target shows in the document\'s bottom-left corner (#174)', async () => {
  const home = tempHome();
  const { config } = appDirs(home);
  mkdirSync(config, { recursive: true });
  writeFileSync(path.join(config, 'settings.json'), '{"schemaVersion":1,"statusBar":false}');
  const file = path.join(home, 'targets.md');
  writeFileSync(file, TARGETS);
  const { window, close } = await launchApp(['--', file], { env, home });
  try {
    await expect(window.getByTestId('document').locator('h1')).toBeVisible();
    await expect(window.getByTestId('status-bar')).toHaveCount(0);
    await window.getByTestId('document').getByRole('link', { name: 'Site' }).hover();
    const target = window.getByTestId('link-target');
    await expect(target).toHaveText('https://example.org/a');
    const box = (await target.boundingBox())!;
    const size = await window.evaluate(() => innerHeight);
    expect([Math.round(box.x), Math.round(box.y + box.height)]).toEqual([0, size]);
    await window.getByTestId('document').getByText('Plain text.').hover();
    await expect(target).toHaveCount(0);
  } finally {
    await close();
    removeTempHome(home);
  }
});

const SOURCE = `# Source

[File](sub/next.md) and [Down](#far-below) and https://example.org/bare now

Plain words here.
${'\nfiller\n'.repeat(80)}
## Far below

The end.
`;

for (const mode of ['the source view', 'edit mode'] as const) {
  test(`in ${mode}, Ctrl+click on a link's target follows it, and a plain click doesn't (#175)`, async () => {
    const dir = tempHome();
    const file = path.join(dir, 'source.md');
    mkdirSync(path.join(dir, 'sub'));
    writeFileSync(file, SOURCE);
    writeFileSync(path.join(dir, 'sub', 'next.md'), '# Next\n');
    const { app, window, close } = await launchApp(['--', file], { env });
    try {
      const shown = window.locator('[data-testid="tab-panel"][data-active="true"] [data-testid="document"]');
      await expect(shown.locator('h1')).toHaveText('Source');
      if (mode === 'edit mode') await pressInMain(app, window, 'E');
      else await window.keyboard.press('ControlOrMeta+U');
      const url = (text: string) => shown.locator('.cm-line').getByText(text, { exact: true });
      const place = (text: string) => url(text).boundingBox().then((box) => ({ x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 }));
      const target = window.getByTestId('link-target');
      const followable = shown.locator('.cm-followable');
      await expect(url('sub/next.md')).toBeVisible();

      // Without the key: nothing is marked, and a click only places the cursor.
      await url('sub/next.md').click();
      await expect(followable).toHaveCount(0);
      await expect(window.getByRole('tab')).toHaveCount(1);

      // The key marks the target the pointer is already on, and letting go clears it.
      await window.keyboard.down('ControlOrMeta');
      await expect(followable).toHaveText('sub/next.md');
      await expect(target).toHaveText(shortenTarget(path.join(dir, 'sub', 'next.md')));
      await window.keyboard.up('ControlOrMeta');
      await expect(followable).toHaveCount(0);
      await expect(target).toHaveCount(0);

      // A file opens in a new tab; this one stays.
      await url('sub/next.md').click({ modifiers: ['ControlOrMeta'] });
      await expect(window.getByRole('tab')).toHaveCount(2);
      await expect(window.getByRole('tab', { selected: true })).toContainText('source.md');
      expect(await shown.locator('.cm-cursor').count()).toBeLessThanOrEqual(1);

      // A bare URL goes to the browser.
      const line = (await shown.locator('.cm-line', { hasText: 'example.org' }).evaluate((element) => {
        const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const at = node.textContent!.indexOf('example.org');
          if (at < 0) continue;
          const range = element.ownerDocument.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + 11);
          const { x, y, width, height } = range.getBoundingClientRect();
          return { x: x + width / 2, y: y + height / 2 };
        }
        return null;
      }))!;
      await window.keyboard.down('ControlOrMeta');
      await window.mouse.click(line.x, line.y);
      await expect.poll(() => opened(app)).toEqual(['https://example.org/bare']);

      // An anchor moves to its heading's line.
      const down = await place('#far-below');
      await window.mouse.click(down.x, down.y);
      await window.keyboard.up('ControlOrMeta');
      await expect(shown.locator('.cm-line', { hasText: '## Far below' })).toBeInViewport();
      await expect(window.getByRole('tab')).toHaveCount(2);
    } finally {
      await close();
      removeTempHome(dir);
    }
  });
}

test('in edit mode Ctrl+click elsewhere adds a cursor, and a link just written is followed once saved (#175)', async () => {
  const dir = tempHome();
  const file = path.join(dir, 'source.md');
  writeFileSync(file, '# Source\n\n[File](next.md)\n\nPlain words here.\n\n');
  writeFileSync(path.join(dir, 'other.md'), '# Other\n');
  const { app, window, close } = await launchApp(['--', file], { env });
  try {
    const shown = window.locator('[data-testid="tab-panel"][data-active="true"] [data-testid="document"]');
    await expect(shown.locator('h1')).toHaveText('Source');
    await pressInMain(app, window, 'E');
    const cursors = shown.locator('.cm-cursor');
    await shown.locator('.cm-line', { hasText: 'Plain words' }).click();
    await expect(cursors).toHaveCount(1);
    // On a link's text, not its target.
    await shown.locator('.cm-line', { hasText: 'File' }).click({ modifiers: ['ControlOrMeta'], position: { x: 14, y: 8 } });
    await expect(cursors).toHaveCount(2);
    await expect(window.getByRole('tab')).toHaveCount(1);

    await window.keyboard.press('Escape');
    await window.keyboard.press('ControlOrMeta+End');
    await window.keyboard.type('[New](other.md)');
    const target = shown.locator('.cm-line').getByText('other.md', { exact: true });
    await target.click({ modifiers: ['ControlOrMeta'] });
    await expect(window.getByTestId('status-message')).toHaveText('Save the file first to follow this link');
    await expect(window.getByRole('tab')).toHaveCount(1);
    await pressInMain(app, window, 'S');
    await expect(window.getByTestId('status-message')).toHaveText('Saved');
    await target.click({ modifiers: ['ControlOrMeta'] });
    await expect(window.getByRole('tab')).toHaveCount(2);
    await expect(window.getByRole('tab').nth(1)).toContainText('other.md');
  } finally {
    await close();
    removeTempHome(dir);
  }
});

test("a link's title shows as galeo's tooltip however the pointer gets there, and goes when it leaves (#193)", async () => {
  const dir = tempHome();
  const file = path.join(dir, 'targets.md');
  writeFileSync(file, TARGETS);
  const { window, close } = await launchApp(['--', file], { env });
  try {
    const document = window.getByTestId('document');
    const heading = document.getByRole('heading', { name: 'Targets' });
    const link = document.getByRole('link', { name: 'Site' });
    const tip = window.locator('.galeo-tooltip');
    for (const from of [heading, window.getByRole('tab')]) {
      await from.hover();
      await link.hover();
      await expect(tip).toBeVisible();
      await expect(tip).toHaveText('Its own title');
      await heading.hover();
      await expect(tip).toBeHidden();
      await expect(link).toHaveAttribute('title', 'Its own title');
    }
  } finally {
    await close();
    removeTempHome(dir);
  }
});
