import AxeBuilder from '@axe-core/playwright';
import path from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { launchApp } from '../helpers/launch';
import { pressInMain } from '../helpers/keys';
import { dropTab, startDraggingFrom } from '../helpers/tab-drag';

// Tab groups across drags, windows, the tab overview and tab search (ADR-043, UX F22).
const docs = path.resolve(import.meta.dirname, '../fixtures/docs');
const [basic, gfm, math, front] = ['basic.md', 'gfm.md', 'math.md', 'frontmatter.md'].map((name) => path.join(docs, name)) as [string, string, string, string];

/** The window's order as main holds it: each tab by file name, a grouped one as name:group. */
const order = (page: Page) =>
  page.evaluate(async () => {
    const snapshot = await window.galeo.tabs.snapshot();
    const names = new Map((snapshot.groups ?? []).map((group) => [group.id, group.name]));
    return snapshot.tabs.map((tab) => {
      const name = tab.path.split(/[\\/]/).at(-1)!;
      return tab.group ? `${name}:${names.get(tab.group)}` : name;
    });
  });
/** Groups the tabs of these files as `name`, as Add to new group does. */
const group = (page: Page, files: string[], name: string) =>
  page.evaluate(
    async ({ files, name }) => {
      const snapshot = await window.galeo.tabs.snapshot();
      return window.galeo.tabs.groupCreate(snapshot.tabs.filter((tab) => files.includes(tab.path)).map((tab) => tab.id), name);
    },
    { files, name },
  );
const tab = (window: Page, name: string) => window.getByRole('tab', { name: new RegExp(`^${name.replace('.', '\\.')}`) });
const label = (window: Page, name: string) => window.getByRole('tab', { name: new RegExp(`^${name} ?, tab group`) });

async function run(window: Page, query: string) {
  await window.keyboard.press('ControlOrMeta+Shift+P');
  await window.getByTestId('palette').getByRole('combobox').fill(query);
  await window.keyboard.press('Enter');
  await expect(window.getByTestId('palette')).toHaveCount(0);
}

/** Drags from `from` to `to`, a fraction of the way along it (across in the bar, down in the side panel). */
async function drag(from: ReturnType<Page['locator']>, to: ReturnType<Page['locator']>, along: number, side: boolean) {
  const box = (await to.boundingBox())!;
  await from.dragTo(to, { targetPosition: side ? { x: box.width / 2, y: box.height * along } : { x: box.width * along, y: box.height / 2 } });
}

for (const side of [false, true]) {
  test(`${side ? 'side panel' : 'bar'}: a tab dropped between two of a group's tabs or just after its label joins it, anywhere else leaves it; a label drags its group`, async () => {
    const { window, close } = await launchApp(['--', basic, gfm, math, front]);
    try {
      await expect(window.getByRole('tab')).toHaveCount(4);
      if (side) {
        await run(window, 'Put tabs on the left');
        await expect(window.getByTestId('side-panel')).toBeVisible();
      }
      await group(window, [gfm, math], 'G');
      await expect.poll(() => order(window)).toEqual(['basic.md', 'gfm.md:G', 'math.md:G', 'frontmatter.md']);
      const grab = (name: string) => tab(window, name).locator('.tab-grab');

      // Between gfm and math: joins G.
      await drag(grab('frontmatter.md'), tab(window, 'math.md'), 0.25, side);
      await expect.poll(() => order(window)).toEqual(['basic.md', 'gfm.md:G', 'frontmatter.md:G', 'math.md:G']);
      // Just after the label, before its first tab: joins G at its start.
      await drag(grab('basic.md'), tab(window, 'gfm.md'), 0.25, side);
      await expect.poll(() => order(window)).toEqual(['basic.md:G', 'gfm.md:G', 'frontmatter.md:G', 'math.md:G']);
      // Just before the label: leaves G, before it.
      await drag(grab('math.md'), label(window, 'G'), 0.25, side);
      await expect.poll(() => order(window)).toEqual(['math.md', 'basic.md:G', 'gfm.md:G', 'frontmatter.md:G']);
      // Past the group's last tab: leaves G, after it.
      await drag(grab('gfm.md'), tab(window, 'frontmatter.md'), 0.75, side);
      await expect.poll(() => order(window)).toEqual(['math.md', 'basic.md:G', 'frontmatter.md:G', 'gfm.md']);

      // The label drags the whole group, here to the end.
      await drag(label(window, 'G').locator('.tab-group-name'), tab(window, 'gfm.md'), 0.75, side);
      await expect.poll(() => order(window)).toEqual(['math.md', 'gfm.md', 'basic.md:G', 'frontmatter.md:G']);
      await expect(window.getByTestId('tab-caret')).toHaveCount(0);
    } finally {
      await close();
    }
  });
}

test("a group's label dragged to another window moves the group whole; a single tab moved there leaves its group", async () => {
  const { app, window, close } = await launchApp(['--', basic, gfm, math, front]);
  try {
    await expect(window.getByRole('tab')).toHaveCount(4);
    await group(window, [gfm, math], 'G');
    await group(window, [front], 'H');
    const other = await newWindow(app, window);

    const token = await startDraggingFrom(window, label(window, 'G').locator('.tab-group-name'));
    const strip = (await other.locator('.tab-strip').boundingBox())!;
    await dropTab(other, token, { x: strip.x + strip.width / 2, y: strip.y + strip.height / 2 });
    await window.mouse.up();
    await expect.poll(() => order(other)).toEqual(['gfm.md:G', 'math.md:G']);
    await expect.poll(() => order(window)).toEqual(['basic.md', 'frontmatter.md:H']);
    await expect(other.getByRole('tab', { selected: true })).toHaveAccessibleName(/^gfm\.md/);

    const single = await startDraggingFrom(window, tab(window, 'frontmatter.md').locator('.tab-grab'));
    await dropTab(other, single, { x: strip.x + strip.width - 4, y: strip.y + strip.height / 2 });
    await window.mouse.up();
    await expect.poll(() => order(other)).toEqual(['gfm.md:G', 'math.md:G', 'frontmatter.md']);
    await expect.poll(() => order(window)).toEqual(['basic.md']);
  } finally {
    await close();
  }
});

test('the tab overview shows a heading per group, and tab search names each tab\'s group and finds tabs by it; both pass axe', async () => {
  const { app, window, close } = await launchApp(['--', basic, gfm, math]);
  try {
    await expect(window.getByRole('tab')).toHaveCount(3);
    await group(window, [gfm, math], 'Release notes');

    await window.keyboard.press('ControlOrMeta+Shift+E');
    const overview = window.getByTestId('tab-overview');
    await expect(overview.locator('.tab-overview-group-name')).toHaveText('Release notes, tab group, 2 tabs');
    await expect(overview.locator('.tab-overview-group [data-testid="overview-card"]')).toHaveCount(2);
    await axe(window, app, '[data-testid="tab-overview"]');
    await window.keyboard.press('Escape');

    await window.keyboard.press('ControlOrMeta+Shift+A');
    await window.getByTestId('tab-search').getByRole('combobox').fill('relnotes');
    const options = window.getByTestId('tab-search-list').getByRole('option');
    await expect(options).toHaveCount(2);
    await expect(options.first()).toContainText('Release notes');
    await axe(window, app, '[data-testid="tab-search"]');
  } finally {
    await close();
  }
});

async function newWindow(app: ElectronApplication, window: Page): Promise<Page> {
  const opened = app.waitForEvent('window');
  await pressInMain(app, window, 'N');
  const other = await opened;
  await expect(other.getByTestId('empty-window')).toBeVisible();
  return other;
}

async function axe(window: Page, app: ElectronApplication, selector: string) {
  for (const scheme of ['light', 'dark'] as const) {
    await app.evaluate(({ nativeTheme }, value) => (nativeTheme.themeSource = value), scheme);
    const results = await new AxeBuilder({ page: window }).setLegacyMode(true).include(selector).analyze();
    expect(results.violations.map((violation) => `${scheme} ${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`)).toEqual([]);
  }
}
