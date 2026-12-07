import type { TabRegistry } from './registry';

interface GroupTransferDeps {
  tabs: TabRegistry;
  /** Main's per-tab mover: a tab's edit grant, warm state and unsaved text go with it (ADR-019). */
  move: (id: string, from: number, to: number, position: number) => boolean;
}

/**
 * Moves a whole group to another window (ADR-043): its tabs, in order and under their ids, by the per-tab
 * mover, then the group made again there with its name, colour and collapsed state. A collapsed group
 * leaves the window showing what it showed; an expanded one shows its first tab. Returns the tab the window
 * shows now, or null when nothing moved.
 */
export function transferGroup({ tabs, move }: GroupTransferDeps, group: string, from: number, to: number, position: number): string | null {
  if (from === to) return null;
  const snapshot = tabs.snapshot(from);
  const found = snapshot.groups?.find((each) => each.id === group);
  if (!found) return null;
  const shown = tabs.snapshot(to).active;
  const ids = snapshot.tabs.filter((tab) => tab.group === group).map((tab) => tab.id);
  const moved = ids.filter((id, index) => move(id, from, to, position + index));
  if (moved.length === 0) return null;
  const made = tabs.createGroup(to, moved, found.name);
  if (made !== null) tabs.recolorGroup(to, made, found.color);
  if (made !== null && found.collapsed && shown !== null) {
    tabs.activate(shown, to);
    tabs.setGroupCollapsed(to, made, true);
    return shown;
  }
  tabs.activate(moved[0]!, to);
  return moved[0]!;
}
