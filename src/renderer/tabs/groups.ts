import { ACCENTS } from '../../shared/accents';
import type { TabGroup, TabView } from '../../shared/tabs';

/** What the tab strip lists (ADR-043): each group's label before its tabs, and the tabs not hidden by a collapsed group. */
type StripItem = { kind: 'tab'; id: string; tab: TabView; index: number } | { kind: 'group'; id: string; group: TabGroup; count: number };

/** A group label's key in the tab list: never a tab's id, which is never prefixed. */
const GROUP_KEY = 'group:';

export const groupKey = (group: string) => `${GROUP_KEY}${group}`;

/** The group a tab list key names, or null for a tab's. */
export function groupOfKey(key: string): string | null {
  return key.startsWith(GROUP_KEY) ? key.slice(GROUP_KEY.length) : null;
}

/**
 * The strip's items in order: a group's label just before its first tab, its tabs after it unless it is
 * collapsed. The shown tab never hides (main expands its group when it is shown; this holds until then).
 */
export function stripItems(tabs: readonly TabView[], groups: readonly TabGroup[], active: string | null): StripItem[] {
  const byId = new Map(groups.map((group) => [group.id, group]));
  const counts = new Map<string, number>();
  for (const tab of tabs) if (tab.group) counts.set(tab.group, (counts.get(tab.group) ?? 0) + 1);
  const items: StripItem[] = [];
  let previous: string | undefined;
  tabs.forEach((tab, index) => {
    const group = tab.group ? byId.get(tab.group) : undefined;
    if (group && tab.group !== previous) items.push({ kind: 'group', id: groupKey(group.id), group, count: counts.get(group.id)! });
    previous = tab.group;
    if (!group?.collapsed || tab.id === active) items.push({ kind: 'tab', id: tab.id, tab, index });
  });
  return items;
}

/** A tab's group, and where it is in it: "group API docs, 1 of 2" is what a screen reader hears after its name. */
export function placeInGroup(tabs: readonly TabView[], groups: readonly TabGroup[], id: string): { group: TabGroup; at: number; of: number } | null {
  const tab = tabs.find((each) => each.id === id);
  const group = tab?.group ? groups.find((each) => each.id === tab.group) : undefined;
  if (!group) return null;
  const members = tabs.filter((each) => each.group === group.id);
  return { group, at: members.findIndex((each) => each.id === id) + 1, of: members.length };
}

/** A group's colour: its accent's, the first for a name not known. */
export function groupColor(group: Pick<TabGroup, 'color'>): string {
  return (ACCENTS.find((accent) => accent.name === group.color) ?? ACCENTS[0]!).color;
}

/**
 * The tab to show before the shown tab's group collapses: the first one after the group that stays
 * visible, else the last before it; null when every visible tab is in the group.
 */
export function showInstead(tabs: readonly TabView[], groups: readonly TabGroup[], group: string): string | null {
  const collapsed = new Set(groups.filter((each) => each.collapsed).map((each) => each.id));
  const visible = (tab: TabView) => tab.group !== group && !(tab.group && collapsed.has(tab.group));
  const last = tabs.map((tab) => tab.group).lastIndexOf(group);
  return tabs.slice(last + 1).find(visible)?.id ?? [...tabs.slice(0, Math.max(0, last))].reverse().find(visible)?.id ?? null;
}

/** One item of the strip as it is on show: a tab or a group's label. */
export type Shown = { tab: string } | { group: string };

/**
 * Where a tab dropped before the `slot`-th item on show lands (ADR-043): its place in the window's whole
 * order (before it leaves its own place), and its group. Just after a group's label, between two of
 * its tabs, or just after its last tab with the pointer still over it (`overBefore`) is in that group;
 * anywhere else, just before a label included, is in none.
 */
export function dropTarget(tabs: readonly TabView[], shown: readonly Shown[], slot: number, overBefore = false): { position: number; group: string | null } {
  const groupOf = (item: Shown | undefined) => (item === undefined ? undefined : 'group' in item ? undefined : tabs.find((tab) => tab.id === item.tab)?.group);
  const indexOf = (item: Shown | undefined) => {
    if (item === undefined) return tabs.length;
    return 'group' in item ? tabs.findIndex((tab) => tab.group === item.group) : tabs.findIndex((tab) => tab.id === item.tab);
  };
  const before = shown[slot - 1];
  const after = shown[slot];
  if (before && 'group' in before) return { position: indexOf(before), group: before.group };
  const group = groupOf(before);
  // Between two of its tabs, or just after its last one with the pointer still over that tab.
  if (group !== undefined && (group === groupOf(after) || overBefore)) return { position: indexOf(after), group };
  return { position: indexOf(after), group: null };
}

/** Where a group dragged to before the `slot`-th item on show goes, in the window's order counted without its own tabs. */
export function groupDropPosition(tabs: readonly TabView[], shown: readonly Shown[], slot: number, group: string): number {
  const { position } = dropTarget(tabs, shown, slot);
  return position - tabs.slice(0, position).filter((tab) => tab.group === group).length;
}
