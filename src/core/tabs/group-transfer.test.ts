import { describe, expect, it } from 'vitest';
import { transferGroup } from './group-transfer';
import { TabRegistry } from './registry';

function counterIds() {
  let n = 0;
  return () => `id-${++n}`;
}

function setup() {
  const tabs = new TabRegistry(counterIds());
  const id = (path: string, window: number) => tabs.open(path, window, null, tabs.list(window).at(-1)?.id ?? null).id;
  const [a, b, c] = ['/d/a.md', '/d/b.md', '/d/c.md'].map((path) => id(path, 1)) as [string, string, string];
  const x = id('/d/x.md', 2);
  const moved: string[] = [];
  const move = (tab: string, from: number, to: number, position: number) => (moved.push(tab), tabs.transfer(tab, from, to, position));
  return { tabs, a, b, c, x, moved, move };
}

const names = (tabs: TabRegistry, window: number) => {
  const snapshot = tabs.snapshot(window);
  const groups = new Map((snapshot.groups ?? []).map((group) => [group.id, group.name]));
  return snapshot.tabs.map((tab) => `${tab.path.slice(3, 4)}${tab.group ? `:${groups.get(tab.group)}` : ''}`);
};

describe('transferGroup (ADR-043)', () => {
  it("moves a group's tabs, in order and by the per-tab mover, and remakes it there with its name and colour", () => {
    const { tabs, a, b, c, moved, move } = setup();
    const group = tabs.createGroup(1, [b, c], 'Specs')!;
    tabs.recolorGroup(1, group, 'Green');
    expect(transferGroup({ tabs, move }, group, 1, 2, 0)).toBe(b);
    expect(moved).toEqual([b, c]);
    expect(names(tabs, 2)).toEqual(['b:Specs', 'c:Specs', 'x']);
    expect(tabs.snapshot(2).groups).toMatchObject([{ name: 'Specs', color: 'Green' }]);
    expect(names(tabs, 1)).toEqual(['a']);
    expect(tabs.snapshot(1).groups).toBeUndefined();
    expect(a).toBeTruthy();
  });

  it('keeps a collapsed group collapsed, the window showing what it showed; an expanded one shows its first tab', () => {
    const collapsed = setup();
    const group = collapsed.tabs.createGroup(1, [collapsed.b, collapsed.c], 'Specs')!;
    collapsed.tabs.setGroupCollapsed(1, group, true);
    collapsed.tabs.activate(collapsed.x, 2);
    expect(transferGroup(collapsed, group, 1, 2, 1)).toBe(collapsed.x);
    expect(collapsed.tabs.snapshot(2).groups![0]!.collapsed).toBe(true);
    expect(collapsed.tabs.snapshot(2).active).toBe(collapsed.x);

    const expanded = setup();
    const other = expanded.tabs.createGroup(1, [expanded.b, expanded.c], 'Specs')!;
    expect(transferGroup(expanded, other, 1, 2, 1)).toBe(expanded.b);
    expect(expanded.tabs.snapshot(2).active).toBe(expanded.b);
  });

  it('moves nothing for an unknown group or the same window', () => {
    const { tabs, b, moved, move } = setup();
    const group = tabs.createGroup(1, [b], 'Specs')!;
    expect(transferGroup({ tabs, move }, 'nope', 1, 2, 0)).toBeNull();
    expect(transferGroup({ tabs, move }, group, 1, 1, 0)).toBeNull();
    expect(transferGroup({ tabs, move }, group, 2, 1, 0)).toBeNull();
    expect(moved).toEqual([]);
  });
});
