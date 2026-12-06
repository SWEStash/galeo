import { describe, expect, it } from 'vitest';
import type { TabGroup, TabView } from '../../shared/tabs';
import { groupColor, groupOfKey, orderIndex, placeInGroup, showInstead, stripItems } from './groups';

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

  it("maps a drop before a visible tab to the window's whole order", () => {
    expect(orderIndex(tabs, ['a', 'd'], 1)).toBe(3);
    expect(orderIndex(tabs, ['a', 'd'], 2)).toBe(4);
    expect(orderIndex(tabs, ['a', 'd'], 0)).toBe(0);
  });
});
