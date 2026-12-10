import { describe, expect, it } from 'vitest';
import type { TabGroup, TabView } from '../../shared/tabs';
import { dropTarget, groupColor, groupDropPosition, groupOfKey, placeInGroup, showInstead, stripItems } from './groups';

const tab = (id: string, group?: string): TabView => ({ id, path: `/d/${id}.md`, ...(group ? { group } : {}) });
const api: TabGroup = { id: 'g1', name: 'API docs', color: 'Teal' };
const tabs = [tab('a'), tab('b', 'g1'), tab('c', 'g1'), tab('d')];

describe('tab groups in the strip (ADR-043)', () => {
  it("puts each group's label before its tabs, and hides a collapsed group's tabs but the shown one", () => {
    const keys = (active: string | null, group: TabGroup) => stripItems(tabs, [group], active).map((item) => item.id);
    expect(keys('a', api)).toEqual(['a', 'group:g1', 'b', 'c', 'd']);
    expect(keys('a', { ...api, collapsed: true })).toEqual(['a', 'group:g1', 'd']);
    expect(keys('c', { ...api, collapsed: true })).toEqual(['a', 'group:g1', 'c', 'd']);
    expect(stripItems(tabs, [api], 'a')[1]).toMatchObject({ kind: 'group', count: 2 });
    expect(groupOfKey('group:g1')).toBe('g1');
    expect(groupOfKey('a')).toBeNull();
  });

  it("names a tab's group and its place in it", () => {
    expect(placeInGroup(tabs, [api], 'c')).toEqual({ group: api, at: 2, of: 2 });
    expect(placeInGroup(tabs, [api], 'a')).toBeNull();
  });

  it('colours a group by its accent, the first for one not known', () => {
    expect(groupColor(api)).toBe('#0e9384');
    expect(groupColor({ color: 'Chartreuse' })).toBe('#3a7bd5');
  });

  it("shows the next visible tab after the group before it collapses, else the one before, else none", () => {
    expect(showInstead(tabs, [api], 'g1')).toBe('d');
    expect(showInstead(tabs.slice(0, 3), [api], 'g1')).toBe('a');
    expect(showInstead([tab('b', 'g1')], [api], 'g1')).toBeNull();
    const other: TabGroup = { id: 'g2', name: 'Other', color: 'Red', collapsed: true };
    expect(showInstead([...tabs.slice(0, 3), tab('e', 'g2')], [api, other], 'g1')).toBe('a');
  });

  // The strip as shown: a, the label of g1, b, c, d.
  const shown = [{ tab: 'a' }, { group: 'g1' }, { tab: 'b' }, { tab: 'c' }, { tab: 'd' }];

  it('joins a group dropped just after its label or between two of its tabs, and no group anywhere else', () => {
    expect(dropTarget(tabs, shown, 0)).toEqual({ position: 0, group: null });
    // Before the label is before the group.
    expect(dropTarget(tabs, shown, 1)).toEqual({ position: 1, group: null });
    expect(dropTarget(tabs, shown, 2)).toEqual({ position: 1, group: 'g1' });
    expect(dropTarget(tabs, shown, 3)).toEqual({ position: 2, group: 'g1' });
    // Just after its last tab is outside it.
    expect(dropTarget(tabs, shown, 4)).toEqual({ position: 3, group: null });
    expect(dropTarget(tabs, shown, 5)).toEqual({ position: 4, group: null });
  });

  it("joins a group at its end while the pointer is still over its last tab, and not past it", () => {
    expect(dropTarget(tabs, shown, 4, true)).toEqual({ position: 3, group: 'g1' });
    expect(dropTarget(tabs, shown, 4, false)).toEqual({ position: 3, group: null });
    // A group that ends the window: after its last tab, still in it.
    const last = [tab('a'), tab('b', 'g1'), tab('c', 'g1')];
    const lastShown = [{ tab: 'a' }, { group: 'g1' }, { tab: 'b' }, { tab: 'c' }];
    expect(dropTarget(last, lastShown, 4, true)).toEqual({ position: 3, group: 'g1' });
    // Over a loose tab, nothing changes: the slot before it is loose.
    expect(dropTarget(tabs, shown, 1, true)).toEqual({ position: 1, group: null });
    expect(dropTarget(tabs, shown, 5, true)).toEqual({ position: 4, group: null });
  });

  it("maps a drop to the window's whole order past a collapsed group's hidden tabs", () => {
    const collapsed = [{ tab: 'a' }, { group: 'g1' }, { tab: 'd' }];
    expect(dropTarget(tabs, collapsed, 2)).toEqual({ position: 1, group: 'g1' });
    expect(dropTarget(tabs, collapsed, 3)).toEqual({ position: 4, group: null });
  });

  it("places a dragged group by the order counted without its own tabs", () => {
    expect(groupDropPosition(tabs, shown, 0, 'g1')).toBe(0);
    expect(groupDropPosition(tabs, shown, 5, 'g1')).toBe(2);
    // Within itself, it stays where it is.
    expect(groupDropPosition(tabs, shown, 3, 'g1')).toBe(1);
  });
});
