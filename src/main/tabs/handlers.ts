import type { ReadIdentities } from '../../core/documents/identities';
import type { InputCredits } from '../../core/documents/input-credits';
import type { CrashRecovery } from '../../core/tabs/crashes';
import { SETTLE_MS, type TabDrags } from '../../core/tabs/drags';
import type { DocumentMenus } from '../../core/documents/menus';
import type { WarmTabs } from '../../core/tabs/lifecycle';
import { forPage } from '../../core/tabs/page';
import type { TabRegistry } from '../../core/tabs/registry';
import { transferGroup } from '../../core/tabs/group-transfer';
import { searchable, searchTabs } from '../../core/tabs/search';
import type { OtherWindow } from '../../shared/contracts/ipc';
import type { Handlers } from '../ipc/register';

type TabChannels =
  | 'tabs.snapshot'
  | 'tabs.activated'
  | 'tabs.rendering'
  | 'tabs.rendered'
  | 'tabs.renderAgain'
  | 'tabs.position'
  | 'tabs.zoom'
  | 'tabs.width'
  | 'tabs.pin'
  | 'tabs.notesPanel'
  | 'tabs.menu'
  | 'tabs.groupMenu'
  | 'tabs.groupCreate'
  | 'tabs.groupLabelMenu'
  | 'tabs.groupRename'
  | 'tabs.groupCollapse'
  | 'tabs.groupByFolder'
  | 'tabs.viewState'
  | 'tabs.close'
  | 'tabs.reopenClosed'
  | 'tabs.search'
  | 'tabs.reopenClosedTab'
  | 'tabs.move'
  | 'tabs.dragStart'
  | 'tabs.dragEnd'
  | 'tabs.adopt'
  | 'tabs.groupMove'
  | 'tabs.groupDragStart'
  | 'tabs.moveTo'
  | 'tabs.windows'
  | 'tabs.openSettings';

interface TabHandlerDeps {
  tabs: TabRegistry;
  warm: WarmTabs;
  reads: ReadIdentities;
  /** Which tab each window is rendering, for crash recovery (ADR-002). */
  crashes: Pick<CrashRecovery, 'rendering' | 'rendered'>;
  /** Sends the window main's snapshot again. */
  resync: (window: number) => void;
  /** Main drops what it kept for the tab (the text its links are checked against). */
  closed: (id: string) => void;
  /** Tells the window to hibernate these tabs (ADR-002). */
  demote: (window: number, ids: string[]) => void;
  /** Tells the window a tab's file changed since the read it shows. */
  stale: (window: number, id: string) => void;
  /** A tab's position changed (the session keeps it). */
  positioned: (window: number) => void;
  /** The windows of the sender's profile that closed and can come back: when the last one closed, and how. */
  closedWindows: { at: (window: number) => number | null; reopen: (window: number) => void };
  /** The tab being dragged, if any (ADR-019). */
  drags: TabDrags;
  now: () => number;
  /** Real input per window: starting a drag, listing the windows or a palette move spends one; a drag can spend a held press instead. */
  input: Pick<InputCredits, 'spend' | 'spendPress' | 'received'>;
  /** The tab's right-click menu, built and shown by main. */
  menus: Pick<DocumentMenus, 'tab' | 'groupMenu' | 'groupLabelMenu'>;
  /** The group *Group tabs by folder* puts a file in, or null outside a repository (ADR-043). */
  folderGroup: (path: string) => Promise<string | null>;
  /** Moves a tab to another window, at `position`: false when main refused. */
  move: (id: string, from: number, to: number, position: number) => boolean;
  /** Moves a tab to a new window of its profile. */
  tearOff: (id: string, from: number) => boolean;
  /** Moves a whole group to a new window of its profile (ADR-043). */
  tearOffGroup: (group: string, from: number) => boolean;
  /** The galeo windows other than this one. */
  windows: (window: number) => Promise<OtherWindow[]>;
  focus: (window: number) => void;
  /** Tells every window a tab drag started or ended. */
  dragging: (on: boolean) => void;
  /** Tells one window a tab drag is going on: it opened after the drag started. */
  tellDragging: (window: number) => void;
  /** Runs `run` once `ms` have passed. */
  after: (ms: number, run: () => void) => void;
  /** The home folder: tab search and the tab overview show folders under it as `~/…`. */
  home: string;
}

/**
 * The tab channels, scoped to the sending window. A window naming a tab it doesn't have is out of
 * step with main; it gets main's snapshot again instead of an error (ADR-002).
 */
export function tabHandlers(deps: TabHandlerDeps): Pick<Handlers, TabChannels> {
  const { tabs, warm, reads, crashes, resync, closed, demote, stale, positioned, closedWindows, drags, now, input } = deps;
  /** A tab of the window that can move: not the settings tab. */
  const movable = (id: string, window: number) => {
    const tab = tabs.get(id, window);
    return tab !== undefined && tab.kind !== 'settings';
  };
  const hasGroup = (group: string, window: number) => tabs.snapshot(window).groups?.some((each) => each.id === group) === true;
  /** A tab leaves for a window of its own only when the window keeps another one. */
  const tearOff = (id: string, window: number) => tabs.list(window).length > 1 && deps.tearOff(id, window);
  const demoteAll = (window: number, ids: string[]) => {
    if (ids.length > 0) demote(window, ids);
  };
  return {
    // A page asks for its tabs first thing, listening already: one that opened during a drag hears of it too.
    'tabs.snapshot': (_args, event) => {
      if (drags.dragging(now())) deps.tellDragging(event.sender.id);
      return forPage(tabs.snapshot(event.sender.id), deps.home);
    },
    'tabs.activated': async ([id], event) => {
      const window = event.sender.id;
      if (!tabs.activate(id, window)) return resync(window);
      demoteAll(window, warm.activated(window, id));
      const path = tabs.get(id, window)!.path;
      if (await reads.changed(id, path)) stale(window, id);
    },
    'tabs.rendering': ([id], event) => {
      const window = event.sender.id;
      if (!tabs.get(id, window)) return resync(window);
      crashes.rendering(window, id);
    },
    'tabs.rendered': ([id, weight], event) => {
      const window = event.sender.id;
      if (!tabs.get(id, window)) return resync(window);
      crashes.rendered(window, id);
      demoteAll(window, warm.rendered(window, id, weight));
    },
    'tabs.renderAgain': ([id], event) => {
      if (!tabs.clearCrashed(id, event.sender.id)) resync(event.sender.id);
    },
    'tabs.position': ([id, position], event) => {
      if (tabs.setPosition(id, event.sender.id, position)) positioned(event.sender.id);
      else resync(event.sender.id);
    },
    'tabs.viewState': ([id, state], event) => {
      if (tabs.setViewState(id, event.sender.id, state)) positioned(event.sender.id);
      else resync(event.sender.id);
    },
    'tabs.zoom': ([id, zoom], event) => {
      if (!tabs.setZoom(id, event.sender.id, zoom)) resync(event.sender.id);
    },
    'tabs.width': ([id, width], event) => {
      if (!tabs.setWidth(id, event.sender.id, width)) resync(event.sender.id);
    },
    'tabs.pin': ([id, pinned], event) => {
      if (!tabs.setPinned(id, event.sender.id, pinned)) resync(event.sender.id);
    },
    'tabs.notesPanel': ([open], event) => tabs.setNotesPanel(event.sender.id, open),
    // A choice in a native menu is the reader's own input (the page can't make one): it earns the
    // window a credit, so Reopen and the moves the page runs next work as their shortcuts do.
    'tabs.menu': async ([id], event) => {
      const window = event.sender.id;
      if (!tabs.get(id, window)) return null;
      const choice = await deps.menus.tab(id, window, { canReopen: tabs.closedAt(window) !== null || closedWindows.at(window) !== null });
      if (choice) input.received(window);
      return choice;
    },
    // Group changes are the reader's own arrangement, as pins are: a refused one sends the snapshot again (ADR-043).
    'tabs.groupMenu': async ([id], event) => {
      const window = event.sender.id;
      if (!tabs.get(id, window)) return null;
      return deps.menus.groupMenu(id, window);
    },
    'tabs.groupCreate': ([ids, name], event) => {
      const group = tabs.createGroup(event.sender.id, ids, name);
      if (group === null) resync(event.sender.id);
      return group;
    },
    'tabs.groupLabelMenu': ([group], event) => deps.menus.groupLabelMenu(group, event.sender.id),
    'tabs.groupRename': ([group, name], event) => {
      if (!tabs.renameGroup(event.sender.id, group, name)) resync(event.sender.id);
    },
    'tabs.groupCollapse': ([group, collapsed], event) => {
      if (!tabs.setGroupCollapsed(event.sender.id, group, collapsed)) resync(event.sender.id);
    },
    'tabs.groupByFolder': async (_args, event) => {
      const window = event.sender.id;
      const loose = tabs.snapshot(window).tabs.filter((tab) => !tab.group && !tab.pinned && tab.kind !== 'settings');
      const named = await Promise.all(loose.map(async (tab) => [tab.id, await deps.folderGroup(tab.path)] as const));
      return tabs.groupByNames(window, new Map(named.filter((entry): entry is readonly [string, string] => entry[1] !== null)));
    },
    'tabs.close': ([id], event) => {
      const window = event.sender.id;
      if (!tabs.close(id, window)) return resync(window);
      warm.forget(window, id);
      reads.forget(id);
      closed(id);
    },
    // Whatever closed last comes back: this window's tab, or a whole window of its profile (UX F4), on real input.
    'tabs.reopenClosed': (_args, event) => {
      const window = event.sender.id;
      if (!input.spend(window)) return null;
      const tabAt = tabs.closedAt(window);
      const windowAt = closedWindows.at(window);
      if (windowAt !== null && (tabAt === null || windowAt > tabAt)) {
        closedWindows.reopen(window);
        return null;
      }
      return tabs.reopenClosed(window)?.id ?? null;
    },
    // Only the sender's own tabs: open ones (not the settings tab) and those it closed (UX F16).
    'tabs.search': ([query], event) => {
      const window = event.sender.id;
      return searchTabs(query, searchable(tabs.snapshot(window)), tabs.closedList(window), deps.home);
    },
    'tabs.reopenClosedTab': ([id], event) => {
      const window = event.sender.id;
      if (!tabs.closedList(window).some((tab) => tab.id === id) || !input.spend(window)) return null;
      return tabs.reopenClosedById(window, id)?.id ?? null;
    },
    'tabs.move': ([id, position, group], event) => {
      const moved = group === undefined ? tabs.move(id, event.sender.id, position) : tabs.move(id, event.sender.id, position, group);
      if (!moved) resync(event.sender.id);
    },
    'tabs.groupMove': ([group, position], event) => {
      if (!tabs.moveGroup(event.sender.id, group, position)) resync(event.sender.id);
    },
    'tabs.groupDragStart': ([group, token], event) => {
      const window = event.sender.id;
      if (!hasGroup(group, window) || !(input.spendPress(window) || input.spend(window))) return false;
      if (!drags.start(group, token, window, now(), true)) return false;
      deps.dragging(true);
      return true;
    },
    // The page's token for this drag is what a drop claims it by (ADR-022).
    'tabs.dragStart': ([id, token], event) => {
      const window = event.sender.id;
      // The press that started the drag, however long the reader held it before moving.
      if (!movable(id, window) || !(input.spendPress(window) || input.spend(window))) return false;
      if (!drags.start(id, token, window, now())) return false;
      deps.dragging(true);
      return true;
    },
    // The window the tab was dropped on may ask for it after this: the drag ends a moment later, if
    // no window took it, and a tab dropped outside the window gets a window of its own (ADR-019).
    'tabs.dragEnd': ([id, outside], event) => {
      const window = event.sender.id;
      const drag = drags.pending(id, window);
      if (!drag) return;
      deps.after(SETTLE_MS, () => {
        if (!drags.settle(drag)) return;
        deps.dragging(false);
        if (!outside) return;
        if (drag.group) {
          // A group leaves for a window of its own only when the window keeps a tab outside it.
          if (hasGroup(id, window) && tabs.snapshot(window).tabs.some((tab) => tab.group !== id)) deps.tearOffGroup(id, window);
        } else if (movable(id, window)) tearOff(id, window);
      });
    },
    'tabs.adopt': ([token, position], event) => {
      const to = event.sender.id;
      const drag = drags.claim(token, now());
      if (!drag) return null;
      deps.dragging(false);
      if (drag.window === to) return null;
      if (drag.group) return transferGroup({ tabs, move: deps.move }, drag.id, drag.window, to, position);
      return deps.move(drag.id, drag.window, to, position) ? drag.id : null;
    },
    'tabs.moveTo': async ([id, target], event) => {
      const window = event.sender.id;
      if (!movable(id, window)) return false;
      if (target === 'new') return tabs.list(window).length > 1 && input.spend(window) && deps.tearOff(id, window);
      const others = await deps.windows(window);
      if (!movable(id, window) || !others.some((other) => other.window === target) || !input.spend(window)) return false;
      if (!deps.move(id, window, target, tabs.list(target).length)) return false;
      deps.focus(target);
      return true;
    },
    'tabs.windows': async (_args, event) => (input.spend(event.sender.id) ? deps.windows(event.sender.id) : []),
    'tabs.openSettings': (_args, event) => tabs.openSettings(event.sender.id).id,
  };
}
