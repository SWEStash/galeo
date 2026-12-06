import AxeBuilder from '@axe-core/playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { appDirs, launchApp, removeTempHome, tempHome } from '../helpers/launch';

// Tab groups made by hand (ADR-043, UX F22): in the bar and the side panel, by keys and menus, kept by the session.
const docs = path.resolve(import.meta.dirname, '../fixtures/docs');
const files = ['basic.md', 'gfm.md', 'math.md'].map((name) => path.join(docs, name));

const answer = (app: ElectronApplication, choice: string) => app.evaluate((_electron, value) => void (process.env['GALEO_TEST_MENU_CHOICE'] = value), choice);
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
const groups = (page: Page) => page.evaluate(async () => (await window.galeo.tabs.snapshot()).groups ?? []);
const label = (window: Page, name: string) => window.getByRole('tab', { name: new RegExp(`^${name} ?, tab group`) });
const status = (window: Page) => window.getByTestId('status-message');

async function run(window: Page, query: string) {
  await window.keyboard.press('ControlOrMeta+Shift+P');
  await window.getByTestId('palette').getByRole('combobox').fill(query);
  await window.keyboard.press('Enter');
  await expect(window.getByTestId('palette')).toHaveCount(0);
}

/** Ctrl+Shift+G on the shown tab, Add to new group, and the name typed in place. */
async function newGroup(window: Page, name: string) {
  await window.keyboard.press('ControlOrMeta+Shift+G');
  const field = window.getByTestId('group-name').getByRole('textbox');
  await expect(field).toBeFocused();
  await field.fill(name);
  await window.keyboard.press('Enter');
  await expect(window.getByTestId('group-name')).toHaveCount(0);
}

async function axe(window: Page, app: ElectronApplication, selector: string) {
  for (const scheme of ['light', 'dark'] as const) {
    await app.evaluate(({ nativeTheme }, value) => (nativeTheme.themeSource = value), scheme);
    const results = await new AxeBuilder({ page: window }).setLegacyMode(true).include(selector).analyze();
    expect(results.violations.map((violation) => `${scheme} ${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(' | ')}`)).toEqual([]);
  }
}

test('makes a group in place, adds to it, collapses and renames it by keys, and a restart keeps it', async () => {
  const home = tempHome();
  try {
    const first = await launchApp(['--', ...files], { home, env: { GALEO_TEST_MENU_CHOICE: 'group-new' } });
    try {
      const { app, window } = first;
      await expect(window.getByRole('tab')).toHaveCount(3);
      await window.getByRole('tab', { name: /^gfm\.md/ }).click();
      await newGroup(window, 'API docs');
      await expect(label(window, 'API docs')).toHaveAccessibleName(/^API docs ?, tab group, 1 tab$/);
      await expect(window.getByRole('tab', { name: /^gfm\.md/ })).toHaveAccessibleName(/, group API docs, 1 of 1/);

      const [group] = await groups(window);
      await answer(app, `group-add:${group!.id}`);
      await window.getByRole('tab', { name: /^basic\.md/ }).click({ button: 'right' });
      await expect.poll(() => order(window)).toEqual(['gfm.md:API docs', 'basic.md:API docs', 'math.md']);
      await expect(window.getByRole('tab', { name: /^basic\.md/ })).toHaveAccessibleName(/, group API docs, 2 of 2/);
      await axe(window, app, '[data-testid="tab-bar"]');

      // Collapsing the shown tab's group shows the next tab first; Enter on the label expands it again.
      await label(window, 'API docs').click();
      await expect(status(window)).toHaveText('API docs collapsed');
      await expect(window.getByRole('tab', { selected: true })).toHaveAccessibleName(/^math\.md/);
      await expect(window.getByRole('tab')).toHaveCount(2);
      await expect(label(window, 'API docs')).toHaveAttribute('aria-expanded', 'false');
      await axe(window, app, '[data-testid="tab-bar"]');
      await label(window, 'API docs').focus();
      await window.keyboard.press('Enter');
      await expect(status(window)).toHaveText('API docs expanded');
      await expect(window.getByRole('tab')).toHaveCount(4);

      // Showing a hidden tab expands its group.
      await label(window, 'API docs').click();
      await expect(window.getByRole('tab')).toHaveCount(2);
      await window.keyboard.press('ControlOrMeta+1');
      await expect(window.getByRole('tab', { selected: true })).toHaveAccessibleName(/^gfm\.md/);
      await expect(window.getByRole('tab')).toHaveCount(4);

      await label(window, 'API docs').focus();
      await window.keyboard.press('F2');
      const field = window.getByTestId('group-name').getByRole('textbox');
      await expect(field).toHaveValue('API docs');
      await field.fill('Specs');
      await window.keyboard.press('Enter');
      await expect(label(window, 'Specs')).toBeVisible();

      await label(window, 'Specs').click();
      const session = path.join(appDirs(home).state, 'profiles', 'default', 'session.json');
      await expect.poll(() => existsSync(session) && readFileSync(session, 'utf8').includes('"collapsed": true'), { timeout: 15_000 }).toBe(true);
    } finally {
      await first.close();
    }

    const second = await launchApp([], { home });
    try {
      const { window } = second;
      await expect(label(window, 'Specs')).toHaveAttribute('aria-expanded', 'false');
      await expect.poll(() => order(window)).toEqual(['gfm.md:Specs', 'basic.md:Specs', 'math.md']);
      expect((await groups(window))[0]).toMatchObject({ name: 'Specs', color: 'Blue', collapsed: true });
    } finally {
      await second.close();
    }
  } finally {
    removeTempHome(home);
  }
});

test("a group's menu recolours, ungroups and closes its tabs; pinning takes a tab out", async () => {
  const { app, window, close } = await launchApp(['--', ...files], { env: { GALEO_TEST_MENU_CHOICE: 'group-new' } });
  try {
    await expect(window.getByRole('tab')).toHaveCount(3);
    await window.getByRole('tab', { name: /^math\.md/ }).click();
    await newGroup(window, 'Maths');
    await answer(app, 'colour:Green');
    await label(window, 'Maths').click({ button: 'right' });
    await expect.poll(async () => (await groups(window))[0]?.color).toBe('Green');

    await run(window, 'Pin or unpin tab');
    await expect.poll(() => order(window)).toEqual(['math.md', 'basic.md', 'gfm.md']);
    await expect(window.getByRole('tab', { name: /tab group/ })).toHaveCount(0);

    await window.getByRole('tab', { name: /^gfm\.md/ }).click();
    await answer(app, 'group-new');
    await newGroup(window, 'Docs');
    await answer(app, 'ungroup');
    await label(window, 'Docs').click({ button: 'right' });
    await expect.poll(() => groups(window)).toEqual([]);
    await expect(window.getByRole('tab')).toHaveCount(3);

    await answer(app, 'group-new');
    await newGroup(window, 'Docs');
    await answer(app, 'close-tabs');
    await label(window, 'Docs').click({ button: 'right' });
    await expect.poll(() => order(window)).toEqual(['math.md', 'basic.md']);
  } finally {
    await close();
  }
});

test('in the side panel a group is a header row: ←/→ collapse and expand it; a link from a grouped tab joins it', async () => {
  const home = tempHome();
  const plan = path.join(home, 'plan.md');
  writeFileSync(plan, '# Plan\n\nSee [the next step](next.md).\n');
  writeFileSync(path.join(home, 'next.md'), '# Next\n');
  const { app, window, close } = await launchApp(['--', plan, files[0]!], { home, env: { GALEO_TEST_MENU_CHOICE: 'group-new' } });
  try {
    await expect(window.getByRole('tab')).toHaveCount(2);
    await run(window, 'Put tabs on the left');
    await expect(window.getByTestId('side-panel')).toBeVisible();
    await window.getByRole('tab', { name: /^plan\.md/ }).click();
    await newGroup(window, 'Steps');
    const header = label(window, 'Steps');
    await expect(header).toContainText('1');

    await window.getByTestId('document').getByRole('link', { name: 'the next step' }).click({ button: 'middle' });
    await expect.poll(() => order(window)).toEqual(['plan.md:Steps', 'next.md:Steps', 'basic.md']);
    await expect(header).toHaveAccessibleName(/^Steps ?, tab group, 2 tabs$/);
    await axe(window, app, '[data-testid="side-panel"]');

    await window.getByRole('tab', { name: /^basic\.md/ }).click();
    await header.focus();
    await window.keyboard.press('ArrowLeft');
    await expect(header).toHaveAttribute('aria-expanded', 'false');
    await expect(window.getByRole('tab')).toHaveCount(2);
    await window.keyboard.press('ArrowRight');
    await expect(header).toHaveAttribute('aria-expanded', 'true');
    await expect(window.getByRole('tab')).toHaveCount(4);
  } finally {
    await close();
    removeTempHome(home);
  }
});

test('groups tabs by folder once, by repository and first folder, and the groups are ordinary groups', async () => {
  const home = tempHome();
  const repo = path.join(home, 'acme');
  for (const folder of ['.git', 'docs', 'src']) mkdirSync(path.join(repo, folder), { recursive: true });
  const files = { top: path.join(repo, 'README.md'), docs: path.join(repo, 'docs', 'guide.md'), src: path.join(repo, 'src', 'notes.md'), loose: path.join(home, 'loose.md') };
  for (const file of Object.values(files)) writeFileSync(file, '# Hello\n');
  const { window, close } = await launchApp(['--', files.docs, files.loose, files.top, files.src], { home });
  try {
    await expect(window.getByRole('tab')).toHaveCount(4);
    await run(window, 'Group tabs by folder');
    await expect(status(window)).toHaveText('Grouped 3 tabs by folder');
    await expect.poll(() => order(window)).toEqual(['guide.md:acme / docs', 'loose.md', 'README.md:acme', 'notes.md:acme / src']);

    await label(window, 'acme / docs').focus();
    await window.keyboard.press('F2');
    const field = window.getByTestId('group-name').getByRole('textbox');
    await field.fill('Guide');
    await window.keyboard.press('Enter');
    await expect(label(window, 'Guide')).toBeVisible();

    await run(window, 'Group tabs by folder');
    await expect(status(window)).toHaveText('No loose tab is in a git repository');
  } finally {
    await close();
    removeTempHome(home);
  }
});
