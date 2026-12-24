import { describe, expect, it, vi } from 'vitest';
import { DocumentMenus } from '../../../src/core/documents/menus';
import { TabRegistry } from '../../../src/core/tabs/registry';
import type { MenuItem } from '../../../src/core/ports';
import type { ResolvedLink } from '../../../src/core/links/classify';
import { FakeFileSystem, FakeOsShell } from '../../helpers/fakes';

function setup(
  choice: string | null,
  files: Record<string, string> = { '/d/plans/plan.md': '# plan' },
  platform = 'linux',
  answer?: () => Promise<string | null>,
  { editing = false, spelling = null as { word: string; suggestions: string[] } | null, links = {} as Record<string, ResolvedLink> } = {},
) {
  let n = 0;
  const tabs = new TabRegistry(() => `id-${++n}`);
  const shell = new FakeOsShell();
  const fs = new FakeFileSystem(files);
  const copied: string[] = [];
  const edits: number[] = [];
  const shown: { window: number; items: readonly MenuItem[] }[] = [];
  const spelled: string[] = [];
  const menus = new DocumentMenus({
    tabs,
    fs,
    shell,
    clipboard: { writeText: (text) => copied.push(text) },
    showMenu: async (window, items) => (shown.push({ window, items }), answer ? answer() : choice),
    platform,
    editing: () => editing,
    edit: (window) => void edits.push(window),
    shown: (window) => tabs.snapshot(window).active,
    spelling: () => spelling,
    respell: (window, text) => void spelled.push(`${window} respell ${text}`),
    learn: (word) => void spelled.push(`learn ${word}`),
    link: async (id, window, href) => (id === 'id-1' && window === 1 ? (links[href] ?? null) : null),
  });
  const { id } = tabs.open(Object.keys(files)[0] ?? '/d/gone.md', 1);
  return { menus, tabs, shell, fs, copied, shown, edits, spelled, id };
}

describe('DocumentMenus.path', () => {
  it("offers to copy the tab's path or reveal it in the file manager, as a native menu", async () => {
    const { menus, shown, id } = setup(null);
    await menus.path(id, 1);
    expect(shown).toEqual([
      {
        window: 1,
        items: [
          { id: 'copy-path', label: 'Copy path' },
          { id: 'reveal', label: 'Reveal in Files' },
        ],
      },
    ]);
  });

  it('copies the path main holds for the tab', async () => {
    const { menus, copied, shell, id } = setup('copy-path');
    await menus.path(id, 1);
    expect(copied).toEqual(['/d/plans/plan.md']);
    expect(shell.calls).toEqual([]);
  });

  it('reveals the file in the file manager', async () => {
    const { menus, shell, id } = setup('reveal');
    await menus.path(id, 1);
    expect(shell.calls).toEqual([{ method: 'revealInFileManager', target: '/d/plans/plan.md' }]);
  });

  it("refuses another window's tab, showing nothing", async () => {
    const { menus, shown, id } = setup('reveal');
    await expect(menus.path(id, 2)).rejects.toThrow();
    expect(shown).toEqual([]);
  });
});

const READING = { tree: false, rich: false };

describe('DocumentMenus.document (UX F11)', () => {
  const labels = (shown: { items: readonly MenuItem[] }[]) => shown[0]!.items.map((item) => `${item.label}${item.enabled === false ? ' (off)' : ''}`);

  it('offers Back and Forward with history, Find, Reload and Edit, then the file entries', async () => {
    const { menus, tabs, shown, id } = setup(null);
    await menus.document(id, 1, READING);
    expect(labels(shown)).toEqual(['Back (off)', 'Forward (off)', 'Find…', 'Reload', 'Edit', 'Open with default app', 'Reveal in Files', 'Copy path']);
    tabs.navigate(id, 1, { path: '/d/plans/plan.md', anchor: 'intro' });
    tabs.back(id, 1);
    await menus.document(id, 1, READING);
    expect(shown[1]!.items.slice(0, 2).map((item) => item.enabled ?? true)).toEqual([false, true]);
  });

  it("offers Save while editing, and a JSON tree's entries while one shows", async () => {
    const { menus, shown, id } = setup(null, undefined, 'linux', undefined, { editing: true });
    await menus.document(id, 1, { tree: true, rich: false });
    expect(labels(shown).slice(4, 8)).toEqual(['Save', 'Expand all', 'Collapse all', 'Copy JSON path']);
  });

  it('offers Copy as rich text and Export to PDF while a rendered Markdown document shows', async () => {
    const { menus, shown, id } = setup(null);
    await menus.document(id, 1, { tree: false, rich: true });
    expect(labels(shown).slice(5, 8)).toEqual(['Copy as rich text', 'Export to PDF…', 'Open with default app']);
  });

  it('offers Add note where the view takes notes, handing it back to the page', async () => {
    const { menus, shown, id } = setup('add-note');
    expect(await menus.document(id, 1, { tree: false, rich: true, note: true })).toBe('add-note');
    expect(labels(shown).slice(5, 9)).toEqual(['Copy as rich text', 'Export to PDF…', 'Add note', 'Open with default app']);
  });

  it("turns on edit mode itself, as Ctrl+E does, only for the window's shown tab", async () => {
    const shownTab = setup('edit');
    shownTab.tabs.activate(shownTab.id, 1);
    expect(await shownTab.menus.document(shownTab.id, 1, READING)).toBeNull();
    expect(shownTab.edits).toEqual([1]);
    const hidden = setup('edit');
    expect(await hidden.menus.document(hidden.id, 1, READING)).toBeNull();
    expect(hidden.edits).toEqual([]);
  });

  it('hands the page the commands it runs, and nothing once the tab shows another file', async () => {
    for (const choice of ['back', 'forward', 'find', 'reload', 'save', 'expand-all', 'collapse-all', 'copy-json-path', 'copy-rich', 'export-pdf'] as const) {
      const each = setup(choice);
      expect(await each.menus.document(each.id, 1, READING)).toBe(choice);
    }
    let move = () => {};
    const moved = setup(null, undefined, 'linux', async () => (move(), 'reload'));
    move = () => void moved.tabs.navigate(moved.id, 1, { path: '/d/other.md', anchor: null });
    expect(await moved.menus.document(moved.id, 1, READING)).toBeNull();
  });
});

describe('DocumentMenus.document on a link (#173)', () => {
  const links: Record<string, ResolvedLink> = {
    'https://Example.org': { kind: 'external', url: 'https://example.org/' },
    'mailto:me@example.org': { kind: 'external', url: 'mailto:me@example.org' },
    '../a%20b.md': { kind: 'file', path: '/d/a b.md', anchor: null },
    'next.md#scope': { kind: 'file', path: '/d/next.md', anchor: 'scope' },
    '#intro': { kind: 'anchor', anchor: 'intro' },
    'javascript:alert(1)': { kind: 'refused', reason: 'scheme' },
  };

  it.each([
    ['https://Example.org', 'https://Example.org'],
    ['mailto:me@example.org', 'mailto:me@example.org'],
    ['../a%20b.md', '/d/a b.md'],
    ['next.md#scope', '/d/next.md#scope'],
  ])('offers Copy link first, above a line, and copies %s as %s', async (link, text) => {
    const { menus, shown, copied, id } = setup('copy-link', undefined, 'linux', undefined, { links });
    expect(await menus.document(id, 1, { ...READING, link })).toBeNull();
    expect(shown[0]!.items.slice(0, 2)).toEqual([{ id: 'copy-link', label: 'Copy link', lineAfter: true }, { id: 'back', label: 'Back', enabled: false }]);
    expect(copied).toEqual([text]);
  });

  it.each(['#intro', 'javascript:alert(1)', '/etc/not-in-the-document'])('offers nothing for %s', async (link) => {
    const { menus, shown, copied, id } = setup('copy-link', undefined, 'linux', undefined, { links });
    expect(await menus.document(id, 1, { ...READING, link })).toBeNull();
    expect(shown[0]!.items[0]!.id).toBe('back');
    expect(copied).toEqual([]);
  });
});

describe('DocumentMenus.document (SR-05)', () => {
  it('offers to open a plain document with the default app, reveal it or copy its path, and opens it on choice', async () => {
    const { menus, shell, shown, id } = setup('open-default');
    await menus.document(id, 1, READING);
    expect(shown[0]!.items.slice(-3)).toEqual([
      { id: 'open-default', label: 'Open with default app', enabled: true },
      { id: 'reveal', label: 'Reveal in Files' },
      { id: 'copy-path', label: 'Copy path' },
    ]);
    expect(shell.calls).toEqual([{ method: 'openPath', target: '/d/plans/plan.md' }]);
  });

  it.each([
    ['an executable file', { '/d/tool': '#!/bin/sh' }, true],
    ['a launcher', { '/d/app.desktop': '[Desktop Entry]' }, false],
    ['a missing file', {}, false],
  ] as const)('never opens %s, even when the choice comes back', async (_name, files, executable) => {
    const { menus, shell, shown, fs, id } = setup('open-default', files);
    for (const path of Object.keys(files)) if (executable) fs.makeExecutable(path);
    await menus.document(id, 1, READING);
    expect(shown[0]!.items.find((item) => item.id === 'open-default')).toMatchObject({ enabled: false });
    expect(shell.calls).toEqual([]);
  });

  it('on Windows offers it only for a known document type (ADR-028)', async () => {
    const { menus, shell, shown, id } = setup('open-default', { '/d/page.html': '<p>' }, 'win32');
    await menus.document(id, 1, READING);
    expect(shown[0]!.items.find((item) => item.id === 'open-default')).toMatchObject({ enabled: false });
    expect(shell.calls).toEqual([]);
  });

  it('never opens a document that is a symlink to a launcher', async () => {
    const { menus, shell, shown, fs, id } = setup('open-default', { '/d/notes.md': '# notes', '/d/run.sh': 'echo' });
    fs.delete('/d/notes.md');
    fs.symlink('/d/notes.md', '/d/run.sh');
    await menus.document(id, 1, READING);
    expect(shown[0]!.items.find((item) => item.id === 'open-default')).toMatchObject({ enabled: false });
    expect(shell.calls).toEqual([]);
  });

  it('checks the file again when the choice comes, not only when the menu opened', async () => {
    let choose: ((id: string | null) => void) | undefined;
    const { menus, shell, fs, id } = setup(null, undefined, undefined, () => new Promise((resolve) => (choose = resolve)));
    const done = menus.document(id, 1, READING);
    await vi.waitFor(() => expect(choose).toBeDefined());
    fs.makeExecutable('/d/plans/plan.md');
    choose!('open-default');
    await done;
    expect(shell.calls).toEqual([]);
  });

  it("refuses another window's tab", async () => {
    const { menus, shown, id } = setup('open-default');
    await expect(menus.document(id, 2, READING)).rejects.toThrow();
    expect(shown).toEqual([]);
  });
});

describe('DocumentMenus.tab (UX F4)', () => {
  const entries = (shown: { items: readonly MenuItem[] }[]) => shown[0]!.items.map((item) => `${item.label}${item.enabled === false ? ' (off)' : ''}`);

  it('lists the tab commands, Reopen only when something closed and the moves only with another tab', async () => {
    const { menus, shown, id } = setup(null);
    expect(await menus.tab(id, 1, { canReopen: false })).toBeNull();
    expect(entries(shown)).toEqual(['Close tab', 'Close others (off)', 'Reopen closed tab (off)', 'Move to new window (off)', 'Move to window… (off)', 'Copy path', 'Reveal in Files', 'Pin tab', 'Add to new group', 'Group tabs by folder']);
  });

  it('offers Close others only while another unpinned tab is open', async () => {
    const menu = async (pinOther: boolean) => {
      const each = setup(null);
      const other = each.tabs.open('/d/other.md', 1);
      if (pinOther) each.tabs.setPinned(other.id, 1, true);
      await each.menus.tab(each.id, 1, { canReopen: false });
      return each.shown[0]!.items.find((item) => item.id === 'close-others');
    };
    expect(await menu(false)).toMatchObject({ label: 'Close others', enabled: true });
    expect(await menu(true)).toMatchObject({ enabled: false });
  });

  it('offers Unpin on a pinned tab, and on the Settings tab nothing but the closes, Reopen and the whole window\'s Group tabs by folder', async () => {
    const pinned = setup(null);
    pinned.tabs.open('/d/other.md', 1);
    pinned.tabs.setPinned(pinned.id, 1, true);
    await pinned.menus.tab(pinned.id, 1, { canReopen: true });
    expect(entries(pinned.shown)).toEqual(['Close tab', 'Close others', 'Reopen closed tab', 'Move to new window', 'Move to window…', 'Copy path', 'Reveal in Files', 'Unpin tab', 'Group tabs by folder']);

    const settings = setup(null);
    const tab = settings.tabs.openSettings(1);
    await settings.menus.tab(tab.id, 1, { canReopen: false });
    expect(entries(settings.shown)).toEqual(['Close tab', 'Close others', 'Reopen closed tab (off)', 'Move to new window (off)', 'Move to window… (off)', 'Copy path (off)', 'Reveal in Files (off)', 'Pin tab (off)', 'Group tabs by folder']);
  });

  it('copies the path and reveals the file itself, and hands the other choices to the page', async () => {
    const copy = setup('copy-path');
    expect(await copy.menus.tab(copy.id, 1, { canReopen: false })).toBeNull();
    expect(copy.copied).toEqual(['/d/plans/plan.md']);
    const reveal = setup('reveal');
    expect(await reveal.menus.tab(reveal.id, 1, { canReopen: false })).toBeNull();
    expect(reveal.shell.calls).toEqual([{ method: 'revealInFileManager', target: '/d/plans/plan.md' }]);
    for (const choice of ['close', 'close-others', 'reopen', 'move-new', 'move-to', 'pin', 'group-new'] as const) {
      const each = setup(choice);
      expect(await each.menus.tab(each.id, 1, { canReopen: true })).toBe(choice);
    }
  });

  it('does nothing when the tab closed while its menu was open', async () => {
    let close = () => {};
    const { menus, tabs, copied, id } = setup(null, undefined, 'linux', async () => (close(), 'copy-path'));
    close = () => void tabs.close(id, 1);
    expect(await menus.tab(id, 1, { canReopen: false })).toBeNull();
    expect(copied).toEqual([]);
  });
});

describe('DocumentMenus.document with spell check (#52)', () => {
  const context = { tree: false, rich: false };
  const recieve = { word: 'recieve', suggestions: ['receive', 'relieve'] };

  it("puts a misspelt word's suggestions and Add to dictionary above the usual items, in edit mode", async () => {
    const { menus, shown, id } = setup(null, undefined, 'linux', undefined, { editing: true, spelling: recieve });
    await menus.document(id, 1, context);
    expect(shown[0]!.items.slice(0, 4).map((item) => [item.id, item.label, item.enabled ?? true])).toEqual([
      ['spelling-0', 'receive', true],
      ['spelling-1', 'relieve', true],
      ['learn', 'Add to dictionary', true],
      ['back', 'Back', false],
    ]);
  });

  it('replaces the word with the suggestion chosen, or learns it, in main', async () => {
    const replace = setup('spelling-1', undefined, 'linux', undefined, { editing: true, spelling: recieve });
    expect(await replace.menus.document(replace.id, 1, context)).toBeNull();
    const learn = setup('learn', undefined, 'linux', undefined, { editing: true, spelling: recieve });
    expect(await learn.menus.document(learn.id, 1, context)).toBeNull();
    expect([...replace.spelled, ...learn.spelled]).toEqual(['1 respell relieve', 'learn recieve']);
  });

  it('says when there are no suggestions, and offers no spelling while reading or without a misspelt word', async () => {
    const none = setup(null, undefined, 'linux', undefined, { editing: true, spelling: { word: 'zxqv', suggestions: [] } });
    await none.menus.document(none.id, 1, context);
    expect(none.shown[0]!.items.slice(0, 2)).toEqual([{ id: 'no-suggestions', label: 'No suggestions', enabled: false }, { id: 'learn', label: 'Add to dictionary' }]);

    const reading = setup(null, undefined, 'linux', undefined, { editing: false, spelling: recieve });
    await reading.menus.document(reading.id, 1, context);
    const word = setup(null, undefined, 'linux', undefined, { editing: true, spelling: { word: '', suggestions: [] } });
    await word.menus.document(word.id, 1, context);
    expect([reading.shown[0]!.items[0]!.id, word.shown[0]!.items[0]!.id]).toEqual(['back', 'back']);
  });
});

describe('DocumentMenus tab groups (ADR-043)', () => {
  it("offers the window's other groups to add to, and its own to remove from; nothing for a pinned or settings tab", async () => {
    const { menus, tabs, shown, id } = setup(null);
    const other = tabs.open('/d/other.md', 1).id;
    tabs.createGroup(1, [other], 'Specs');
    const own = tabs.createGroup(1, [id], 'Plans')!;
    await menus.tab(id, 1, { canReopen: false });
    expect(shown[0]!.items.slice(-4, -1)).toEqual([
      { id: 'group-new', label: 'Add to new group' },
      { id: 'group-add', label: 'Add to group', submenu: [{ id: `group-add:${tabs.snapshot(1).groups![1]!.id}`, label: 'Specs' }] },
      { id: 'group-remove', label: 'Remove from Plans' },
    ]);
    tabs.setPinned(other, 1, true);
    expect(await menus.groupMenu(other, 1)).toBeNull();
    expect(shown).toHaveLength(1);
    expect(own).toBeTruthy();
  });

  it('adds to and removes from a group in main, handing only a new group back to the page', async () => {
    const joined = setup('group-add:id-3');
    const second = joined.tabs.open('/d/other.md', 1).id;
    const group = joined.tabs.createGroup(1, [second], 'Specs')!;
    expect(group).toBe('id-3');
    expect(await joined.menus.groupMenu(joined.id, 1)).toBeNull();
    expect(joined.tabs.snapshot(1).tabs.map((tab) => tab.group)).toEqual([group, group]);

    const removed = setup('group-remove');
    removed.tabs.createGroup(1, [removed.id], 'Solo');
    expect(await removed.menus.groupMenu(removed.id, 1)).toBeNull();
    expect(removed.tabs.snapshot(1).groups).toBeUndefined();

    const created = setup('group-new');
    expect(await created.menus.groupMenu(created.id, 1)).toBe('group-new');
  });

  it("shows a group's menu: recolours and ungroups in main, hands collapse, rename and close back", async () => {
    const menuOf = async (choice: string) => {
      const each = setup(choice);
      const group = each.tabs.createGroup(1, [each.id], 'Plans')!;
      return { each, group, answer: await each.menus.groupLabelMenu(group, 1) };
    };
    const { each, answer } = await menuOf('colour:Green');
    expect(answer).toBeNull();
    expect(each.shown[0]!.items.map((item) => item.label)).toEqual(['Collapse', 'Rename…', 'Colour', 'Ungroup', 'Group tabs by folder', 'Close 1 tab']);
    // Every tab is grouped: nothing is left to group by folder.
    expect(each.shown[0]!.items[4]!.enabled).toBe(false);
    expect(each.shown[0]!.items[2]!.submenu!.find((item) => item.checked)).toMatchObject({ label: 'Blue' });
    expect(each.tabs.snapshot(1).groups![0]!.color).toBe('Green');
    const ungrouped = await menuOf('ungroup');
    expect(ungrouped.answer).toBeNull();
    expect(ungrouped.each.tabs.snapshot(1).groups).toBeUndefined();
    for (const choice of ['collapse', 'rename', 'close-tabs', 'group-by-folder'] as const) expect((await menuOf(choice)).answer).toBe(choice);
    const collapsed = setup('expand');
    const group = collapsed.tabs.createGroup(1, [collapsed.id], 'Plans')!;
    collapsed.tabs.setGroupCollapsed(1, group, true);
    expect(await collapsed.menus.groupLabelMenu(group, 1)).toBe('expand');
    expect(collapsed.shown[0]!.items[0]).toEqual({ id: 'expand', label: 'Expand' });
    expect(await collapsed.menus.groupLabelMenu('no-such-group', 1)).toBeNull();
  });
});
