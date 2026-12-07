import { describe, expect, it } from 'vitest';
import { TabRegistry } from './registry';

function counterIds() {
  let n = 0;
  return () => `id-${++n}`;
}

/** A window of tabs a.md, b.md… in order; returns the registry and each name's tab id. */
function windowOf(...names: string[]) {
  const tabs = new TabRegistry(counterIds());
  const ids: Record<string, string> = {};
  for (const name of names) ids[name] = tabs.open(`/d/${name}.md`, 1, null, Object.values(ids).at(-1) ?? null).id;
  // Reopened ones above go first when `after` is null; put them in the order given.
  names.forEach((name, index) => tabs.move(ids[name]!, 1, index));
  return { tabs, ids };
}

/** The window's order as names, each grouped one as name:groupName. */
function order(tabs: TabRegistry): string[] {
  const snapshot = tabs.snapshot(1);
  const names = new Map((snapshot.groups ?? []).map((group) => [group.id, group.name]));
  return snapshot.tabs.map((tab) => {
    const name = tab.path.replace(/^\/d\/|\.md$/g, '');
    return tab.group ? `${name}:${names.get(tab.group)}` : name;
  });
}

describe('tab groups (ADR-043)', () => {
  it('makes a group where its first tab is, the others following it, coloured by the next accent', () => {
    const { tabs, ids } = windowOf('a', 'b', 'c', 'd', 'e');
    const api = tabs.createGroup(1, [ids['d']!, ids['b']!], '  API docs ');
    expect(order(tabs)).toEqual(['a', 'b:API docs', 'd:API docs', 'c', 'e']);
    expect(tabs.snapshot(1).groups).toEqual([{ id: api, name: 'API docs', color: 'Blue' }]);
    tabs.createGroup(1, [ids['e']!], 'Notes');
    expect(tabs.snapshot(1).groups!.map((group) => group.color)).toEqual(['Blue', 'Teal']);
  });

  it('refuses a group of a pinned tab or the settings tab, and an empty or overlong name', () => {
    const { tabs, ids } = windowOf('a', 'b');
    tabs.setPinned(ids['a']!, 1, true);
    const settings = tabs.openSettings(1);
    expect(tabs.createGroup(1, [ids['a']!], 'x')).toBeNull();
    expect(tabs.createGroup(1, [settings.id], 'x')).toBeNull();
    expect(tabs.createGroup(1, [ids['b']!], '   ')).toBeNull();
    expect(tabs.createGroup(1, [ids['b']!], 'x'.repeat(61))).toBeNull();
    expect(tabs.createGroup(1, [ids['b']!], 'x'.repeat(60))).not.toBeNull();
  });

  it('makes a group of a tab in another group where it is, and the emptied group goes', () => {
    const { tabs, ids } = windowOf('a', 'b', 'c');
    tabs.createGroup(1, [ids['a']!, ids['b']!], 'One');
    tabs.createGroup(1, [ids['a']!], 'Two');
    expect(order(tabs)).toEqual(['a:Two', 'b:One', 'c']);
    tabs.createGroup(1, [ids['b']!], 'Three');
    expect(order(tabs)).toEqual(['a:Two', 'b:Three', 'c']);
    expect(tabs.snapshot(1).groups!.map((group) => group.name)).toEqual(['Two', 'Three']);
  });

  it('adds a tab at the end of a group, and takes it out to just after the group; an empty group goes', () => {
    const { tabs, ids } = windowOf('a', 'b', 'c', 'd');
    const group = tabs.createGroup(1, [ids['b']!, ids['c']!], 'G')!;
    expect(tabs.addToGroup(ids['a']!, 1, group)).toBe(true);
    expect(order(tabs)).toEqual(['b:G', 'c:G', 'a:G', 'd']);
    expect(tabs.removeFromGroup(ids['b']!, 1)).toBe(true);
    expect(order(tabs)).toEqual(['c:G', 'a:G', 'b', 'd']);
    tabs.removeFromGroup(ids['c']!, 1);
    tabs.removeFromGroup(ids['a']!, 1);
    expect(tabs.snapshot(1).groups).toBeUndefined();
    expect(tabs.addToGroup(ids['d']!, 1, group)).toBe(false);
  });

  it('never lets a move split a group: a loose tab lands after it, a grouped one stays inside its own', () => {
    const { tabs, ids } = windowOf('a', 'b', 'c', 'd', 'e');
    const group = tabs.createGroup(1, [ids['b']!, ids['c']!, ids['d']!], 'G')!;
    tabs.move(ids['a']!, 1, 2);
    expect(order(tabs)).toEqual(['b:G', 'c:G', 'd:G', 'a', 'e']);
    tabs.move(ids['b']!, 1, 4);
    expect(order(tabs)).toEqual(['c:G', 'd:G', 'b:G', 'a', 'e']);
    tabs.move(ids['d']!, 1, 1, null);
    expect(order(tabs)).toEqual(['c:G', 'b:G', 'd', 'a', 'e']);
    tabs.move(ids['e']!, 1, 1, group);
    expect(order(tabs)).toEqual(['c:G', 'e:G', 'b:G', 'd', 'a']);
    expect(tabs.move(ids['a']!, 1, 0, 'no-such-group')).toBe(false);
  });

  it('opens a tab from a link in a grouped tab right after it, in its group; any other open stays loose', () => {
    const { tabs, ids } = windowOf('a', 'b', 'c', 'd');
    tabs.createGroup(1, [ids['b']!, ids['c']!], 'G');
    tabs.activate(ids['b']!, 1);
    tabs.open('/d/link.md', 1, null, undefined, ids['b']);
    expect(order(tabs)).toEqual(['a', 'b:G', 'link:G', 'c:G', 'd']);
    tabs.open('/d/other.md', 1);
    expect(order(tabs)).toEqual(['a', 'b:G', 'link:G', 'c:G', 'other', 'd']);
    tabs.open('/d/loose-link.md', 1, null, undefined, ids['a']);
    expect(order(tabs).at(-1)).toBe('d');
    expect(order(tabs)).toContain('loose-link');
  });

  it('takes a tab out of its group when pinned', () => {
    const { tabs, ids } = windowOf('a', 'b');
    tabs.createGroup(1, [ids['a']!, ids['b']!], 'G');
    tabs.setPinned(ids['b']!, 1, true);
    expect(order(tabs)).toEqual(['b', 'a:G']);
    expect(tabs.snapshot(1).tabs[0]).toMatchObject({ pinned: true });
    expect(tabs.move(ids['b']!, 1, 1, tabs.snapshot(1).groups![0]!.id)).toBe(false);
  });

  it('renames, recolours with an accent only, and collapses; showing a tab of a collapsed group expands it', () => {
    const { tabs, ids } = windowOf('a', 'b');
    const group = tabs.createGroup(1, [ids['b']!], 'G')!;
    expect(tabs.renameGroup(1, group, ' Specs ')).toBe(true);
    expect(tabs.renameGroup(1, group, '')).toBe(false);
    expect(tabs.recolorGroup(1, group, 'Purple')).toBe(true);
    expect(tabs.recolorGroup(1, group, '#ff0000')).toBe(false);
    expect(tabs.setGroupCollapsed(1, group, true)).toBe(true);
    expect(tabs.snapshot(1).groups).toEqual([{ id: group, name: 'Specs', color: 'Purple', collapsed: true }]);
    tabs.activate(ids['a']!, 1);
    expect(tabs.snapshot(1).groups![0]!.collapsed).toBe(true);
    tabs.activate(ids['b']!, 1);
    expect(tabs.snapshot(1).groups![0]!.collapsed).toBeUndefined();
  });

  it('ungroups, leaving the tabs where they are', () => {
    const { tabs, ids } = windowOf('a', 'b', 'c');
    const group = tabs.createGroup(1, [ids['b']!, ids['c']!], 'G')!;
    expect(tabs.ungroup(1, group)).toBe(true);
    expect(order(tabs)).toEqual(['a', 'b', 'c']);
    expect(tabs.snapshot(1).groups).toBeUndefined();
  });

  it('reopens a closed tab in its group when it comes back beside it, and loose once the group is gone', () => {
    const { tabs, ids } = windowOf('a', 'b', 'c', 'd');
    const group = tabs.createGroup(1, [ids['b']!, ids['c']!], 'G')!;
    tabs.close(ids['c']!, 1);
    tabs.reopenClosed(1);
    expect(order(tabs)).toEqual(['a', 'b:G', 'c:G', 'd']);
    tabs.close(ids['b']!, 1);
    const c = tabs.snapshot(1).tabs.find((tab) => tab.path === '/d/c.md')!;
    tabs.close(c.id, 1);
    expect(tabs.snapshot(1).groups).toBeUndefined();
    tabs.reopenClosed(1);
    expect(order(tabs)).toEqual(['a', 'c', 'd']);
    expect(group).toBeTruthy();
  });

  it('takes a single tab out of its group when it moves to another window', () => {
    const { tabs, ids } = windowOf('a', 'b');
    tabs.createGroup(1, [ids['a']!], 'G');
    expect(tabs.transfer(ids['a']!, 1, 2, 0)).toBe(true);
    expect(tabs.snapshot(2).tabs[0]!.group).toBeUndefined();
    expect(tabs.snapshot(1).groups).toBeUndefined();
  });

  it('keeps groups in the session by index, and restores them under new ids', () => {
    const { tabs, ids } = windowOf('a', 'b', 'c');
    const group = tabs.createGroup(1, [ids['b']!, ids['c']!], 'G')!;
    tabs.recolorGroup(1, group, 'Green');
    tabs.setGroupCollapsed(1, group, true);
    const state = tabs.exportWindow(1);
    expect(state.groups).toEqual([{ name: 'G', color: 'Green', collapsed: true }]);
    expect(state.tabs.map((tab) => tab.group)).toEqual([undefined, 0, 0]);
    const restored = new TabRegistry(() => `r-${Math.random()}`);
    restored.restoreWindow(1, state);
    expect(order(restored)).toEqual(['a', 'b:G', 'c:G']);
    expect(restored.snapshot(1).groups![0]).toMatchObject({ name: 'G', color: 'Green', collapsed: true });
    expect(restored.snapshot(1).groups![0]!.id).not.toBe(group);
  });

  it('restores a hand-edited session sanely: tabs of a group put together, unused groups and unknown colours dropped', () => {
    const tabs = new TabRegistry(counterIds());
    const entry = (name: string) => ({ entries: [{ path: `/d/${name}.md`, anchor: null }], index: 0 });
    tabs.restoreWindow(1, {
      active: null,
      groups: [{ name: 'G', color: 'Chartreuse' }, { name: 'Unused', color: 'Blue' }],
      tabs: [{ ...entry('p'), pinned: true, group: 0 }, { ...entry('a'), group: 0 }, entry('b'), { ...entry('c'), group: 0 }, { ...entry('d'), group: 7 }],
    });
    expect(order(tabs)).toEqual(['p', 'a:G', 'c:G', 'b', 'd']);
    expect(tabs.snapshot(1).groups).toEqual([{ id: expect.any(String), name: 'G', color: 'Blue' }]);
  });
});

describe('grouping by name (ADR-043: Group tabs by folder)', () => {
  it('makes one group per name, joins a group already so named, and leaves pinned, grouped and unnamed tabs alone', () => {
    const { tabs, ids } = windowOf('a', 'b', 'c', 'd', 'e', 'f');
    tabs.createGroup(1, [ids['f']!], 'acme');
    tabs.createGroup(1, [ids['e']!], 'Mine');
    tabs.setPinned(ids['a']!, 1, true);
    const names = new Map([
      [ids['a']!, 'acme'],
      [ids['b']!, 'acme / docs'],
      [ids['c']!, 'acme'],
      [ids['d']!, 'acme / docs'],
      [ids['e']!, 'acme'],
    ]);
    expect(tabs.groupByNames(1, names)).toBe(3);
    expect(order(tabs)).toEqual(['a', 'b:acme / docs', 'd:acme / docs', 'e:Mine', 'f:acme', 'c:acme']);
    expect(tabs.snapshot(1).groups!.map((group) => group.name)).toEqual(['acme / docs', 'Mine', 'acme']);
  });

  it('changes nothing when no tab is named', () => {
    const { tabs } = windowOf('a', 'b');
    expect(tabs.groupByNames(1, new Map())).toBe(0);
    expect(order(tabs)).toEqual(['a', 'b']);
  });
});

describe('moving a whole group (ADR-043)', () => {
  it('moves its tabs together to a loose place, never into another group or the pinned block', () => {
    const { tabs, ids } = windowOf('p', 'a', 'b', 'c', 'd', 'e');
    tabs.setPinned(ids['p']!, 1, true);
    const g = tabs.createGroup(1, [ids['b']!, ids['c']!], 'G')!;
    tabs.createGroup(1, [ids['d']!, ids['e']!], 'H');
    // Order without G: p a d e; position 4 is the end.
    expect(tabs.moveGroup(1, g, 4)).toBe(true);
    expect(order(tabs)).toEqual(['p', 'a', 'd:H', 'e:H', 'b:G', 'c:G']);
    // Position 3 is inside H: it goes just after H.
    tabs.moveGroup(1, g, 3);
    expect(order(tabs)).toEqual(['p', 'a', 'd:H', 'e:H', 'b:G', 'c:G']);
    tabs.moveGroup(1, g, 0);
    expect(order(tabs)).toEqual(['p', 'b:G', 'c:G', 'a', 'd:H', 'e:H']);
    expect(tabs.moveGroup(1, 'no-such-group', 0)).toBe(false);
    expect(tabs.moveGroup(2, g, 0)).toBe(false);
  });
});
