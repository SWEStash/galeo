import type { Separator, SeparatorChoice } from '../../shared/csv';
import type { GaleoApi } from '../../shared/contracts';
import type { DocumentContent, DocumentRecord, TextEncoding } from '../../shared/documents';
import type { FormatId, ViewMode } from '../../shared/formats';
import { widthStep } from '../document/width';
import { zoomStep } from '../document/zoom';
import type { Place, ReaderWidth, ScrollAnchor, TabGroup, TabSnapshot, TabView, TabViewState } from '../../shared/tabs';
import { showInstead } from './groups';
import { ignoreFailure } from './closed-tab';
import { clamp } from '../../shared/math';
import type { VimMode } from '../edit/vim-keys';

/** What the tab bar and status bar show about a tab, as its document reports it. */
export interface TabStatus {
  state: DocumentContent['state'];
  format: FormatId | null;
  view: ViewMode | null;
  encoding: TextEncoding | null;
  /** The file's lines, in the source view only (the others wrap to the window). */
  lines: number | null;
  /** Words of prose (Markdown once rendered, and `.txt`); null where counting words means nothing. */
  words: number | null;
  /** A log following its end. */
  follow: boolean;
  /** In edit mode (ADR-013). */
  editing: boolean;
  /** Vim's mode while editing with Vim keys (#51); absent without them. */
  vimMode?: VimMode | null;
  /** Edited, with changes not saved yet. */
  dirty: boolean;
  /** Markdown's task items, done of all, once rendered; null without any. */
  tasks?: { done: number; total: number } | null;
  /** What changed since the reader last looked (ADR-030): "3 changes", or why nothing is marked. */
  changes?: string | null;
  /** How many notes the tab's file has (ADR-041): the status bar's count opens the notes panel. */
  notes?: number;
  /** The marks compare with the last commit, not the last look (ADR-040): the change count's menu says so. */
  comparing?: 'head';
  /** While a table shows: its separator choice, the one the reader found (Auto's pick), its header (ADR-021). */
  table?: { separator: SeparatorChoice; found: Separator | null; header: boolean } | null;
  /**
   * What the status bar's view menu offers: the views the document has, and wrap and the outline
   * where they apply (their state; null where they don't); `followable` for a log.
   */
  options?: { rendered: boolean; split: boolean; wrap: boolean | null; outline: boolean | null; followable: boolean };
}

export interface TabsView {
  revision: number;
  /** In main's order, with the format and folder main adds for the page. */
  tabs: TabView[];
  /** The tab this window shows; the window decides it and tells main (ADR-002). */
  active: string | null;
  /** Whether main's latest snapshot has the notes panel open (ADR-041); absent before the first. */
  notesPanel?: boolean;
  /** The window's tab groups (ADR-043), in order, as main's latest snapshot has them and this window just changed them. */
  groups: TabGroup[];
  /** Tabs with rendered content: the active one and the warm ones. The rest are hibernated. */
  rendered: ReadonlySet<string>;
  /** How many times main said a tab's file changed; each one reads it again. */
  reads: ReadonlyMap<string, number>;
  statuses: ReadonlyMap<string, TabStatus>;
  /** Each tab's zoom (1 when absent); zoom is per tab and scales the document only. */
  zooms: ReadonlyMap<string, number>;
  /** Each tab's own reader width; absent while it follows the `measure` setting. */
  widths: ReadonlyMap<string, ReaderWidth>;
  /** Tabs that took a new version of their file from disk within the last second (UX F4 `↻`). */
  reloaded: ReadonlySet<string>;
  /** Tabs whose file changed on disk while another tab was shown; showing one clears it (UX F4 `•`). */
  updated: ReadonlySet<string>;
  /** Tabs that were rendering when the window's renderer crashed: not rendered until the reader asks (ADR-002). */
  crashed: ReadonlySet<string>;
  /** A tab is being dragged, in this window or another: the whole tab bar takes the drop (ADR-019). */
  dragging: boolean;
}

/** The tab the window shows, if any. */
export function shownTab(view: Pick<TabsView, 'tabs' | 'active'>): TabView | undefined {
  return view.tabs.find((tab) => tab.id === view.active);
}

/** How long a tab shows that it reloaded. */
const RELOADED_MS = 1000;

type TabsApi = Pick<
  GaleoApi['tabs'],
  | 'snapshot'
  | 'activated'
  | 'close'
  | 'move'
  | 'groupMove'
  | 'groupDragStart'
  | 'reopenClosed'
  | 'reopenClosedTab'
  | 'position'
  | 'zoom'
  | 'width'
  | 'pin'
  | 'groupCreate'
  | 'groupRename'
  | 'groupCollapse'
  | 'viewState'
  | 'renderAgain'
  | 'onChanged'
  | 'onDemote'
  | 'onStale'
  | 'onGoTo'
  | 'dragStart'
  | 'dragEnd'
  | 'adopt'
  | 'onDragging'
>;

export interface TabStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): TabsView;
  /** Pulls main's tabs and follows its snapshots from then on. */
  start(): Promise<void>;
  stop(): void;
  activate(id: string): void;
  /** Closes the tab; one with unsaved changes closes only if the guard agrees (ADR-013). */
  close(id: string): void;
  /**
   * Closes every other unpinned tab (#39), showing this one. Each with unsaved changes is shown and
   * asked about in turn, as closing the window does; a Cancel keeps it and the rest.
   */
  closeOthers(id: string): Promise<void>;
  /** What `close` asks before closing a tab with unsaved changes. */
  setCloseGuard(guard: ((id: string) => Promise<boolean>) | null): void;
  /**
   * Main owns the order: the new order shows once its snapshot arrives. A drop names the group the tab
   * lands in, or null for none (ADR-043); without it the tab stays in its group.
   */
  move(id: string, position: number, group?: string | null): void;
  /** Moves a whole group to `position`, counted without its own tabs (ADR-043). */
  moveGroup(group: string, position: number): void;
  /** Pins or unpins the tab; main moves it into or out of the pinned block. */
  pin(id: string, pinned: boolean): void;
  /** Makes a group of these tabs (ADR-043): its id once main made it, or null when main refused. */
  createGroup(ids: string[], name: string): Promise<string | null>;
  renameGroup(group: string, name: string): void;
  /**
   * Collapses or expands the group, here at once. Collapsing the shown tab's group shows the next visible
   * tab first; false when there is none, and the group stays open.
   */
  collapseGroup(group: string, collapsed: boolean): boolean;
  reopenClosed(): void;
  /** Reopens one closed tab by the id tab search gave it (UX F16). */
  reopenClosedTab(id: string): void;
  /** The reader scrolled a tab: kept here for its next wake, and reported to main for history and sessions. */
  moved(id: string, position: ScrollAnchor): void;
  positionOf(id: string): ScrollAnchor | null;
  /** Where the link that opened the tab pointed, while it has no place of its own yet. */
  anchorOf(id: string): string | null;
  /** Where main asked the tab to go (`path:42`, `path#heading`; #88), until its document takes it; a new token each time. */
  placeOf(id: string): { place: Place; token: number } | null;
  /** The tab's document went to its place. */
  placeTaken(id: string, token: number): void;
  /** How the tab's document is shown: the reader's chosen view and follow state (the session keeps it). */
  viewStateOf(id: string): TabViewState;
  setViewState(id: string, state: TabViewState): void;
  setStatus(id: string, status: TabStatus): void;
  /** Reads the tab again, keeping its place (a changed file, or another encoding). */
  reread(id: string): void;
  zoom(id: string, direction: 'in' | 'out' | 'reset'): void;
  /** Steps the tab's reader width from its own or, without one, from the `measure` setting. */
  width(id: string, direction: 'wider' | 'narrower' | 'reset' | 'full', setting: ReaderWidth): void;
  /** The tab now shows a new version of its file. */
  reloaded(id: string): void;
  /** Renders a tab that crashed the window, in the source view if the reader picked it. */
  renderAgain(id: string, view?: 'source'): Promise<void>;
  /** The reader started dragging the tab: another window may take it (ADR-019). */
  dragStarted(id: string, token: string): void;
  /** The reader started dragging a group's label: another window may take the whole group (ADR-043). */
  groupDragStarted(group: string, token: string): void;
  /** The tab (or group) this window's latest drag carried, if `token` is that drag's: a drop back here is a reorder. */
  draggedHere(token: string): string | null;
  /** The tab this window is dragging, while the drag lasts (not a group's): one dropped in a group joins it. */
  held(): string | null;
  /** The drag ended; `outside`: with the pointer out of the window, where the tab gets a window of its own unless another galeo window takes it. */
  dragEnded(id: string, outside: boolean): void;
  /** Another window's tab was dropped here, at `position`: shown once main's snapshot brings it. */
  adopt(token: string, position: number): void;
}

/**
 * This window's mirror of main's tab registry, for `useSyncExternalStore` (ADR-006). Main owns which
 * tabs exist and their order; a snapshot replaces the mirror only if its revision is newer. Which
 * tab is active is decided here, at once, and reported afterwards.
 */
export function createTabStore(api: TabsApi): TabStore {
  let view: TabsView = {
    revision: -1,
    tabs: [],
    active: null,
    rendered: new Set(),
    reads: new Map(),
    statuses: new Map(),
    zooms: new Map(),
    widths: new Map(),
    reloaded: new Set(),
    updated: new Set(),
    crashed: new Set(),
    dragging: false,
    groups: [],
  };
  const reloadTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const positions = new Map<string, ScrollAnchor>();
  const anchors = new Map<string, string>();
  const places = new Map<string, { place: Place; token: number }>();
  let placeTokens = 0;
  const viewStates = new Map<string, TabViewState>();
  let unsubscribe: (() => void)[] = [];
  /** A tab to activate as soon as a snapshot has it (a reopened one, before main's snapshot). */
  let wanted: string | null = null;
  /** Shows a tab main brought back: now, or once main's snapshot has it. */
  const show = (id: string | null) => {
    if (!id) return;
    if (view.tabs.some((tab) => tab.id === id)) store.activate(id);
    else wanted = id;
  };
  // This window's latest tab drag, kept past its end: the drop back here comes after it (ADR-022).
  let ownDrag: { id: string; token: string } | null = null;
  // The tab dragged now; kept here, not in a strip, since React Aria renders the tab list twice.
  let holding: string | null = null;
  /** Activations reported to main that it hasn't answered yet; until then its snapshots may predate them. */
  let reporting = 0;
  const listeners = new Set<() => void>();

  const set = (next: Partial<TabsView>) => {
    const merged = { ...view, ...next };
    // Rendered tabs and read counts only name tabs that still exist; the active one is always rendered.
    const ids = new Set(merged.tabs.map((tab) => tab.id));
    const rendered = new Set([...merged.rendered].filter((id) => ids.has(id)));
    if (merged.active) rendered.add(merged.active);
    const own = <V,>(map: ReadonlyMap<string, V>) => new Map([...map].filter(([id]) => ids.has(id)));
    const reloaded = new Set([...merged.reloaded].filter((id) => ids.has(id)));
    const updated = new Set([...merged.updated].filter((id) => ids.has(id) && id !== merged.active));
    view = { ...merged, rendered, reloaded, updated, reads: own(merged.reads), statuses: own(merged.statuses), zooms: own(merged.zooms), widths: own(merged.widths) };
    for (const id of positions.keys()) if (!ids.has(id)) positions.delete(id);
    for (const id of anchors.keys()) if (!ids.has(id)) anchors.delete(id);
    for (const id of places.keys()) if (!ids.has(id)) places.delete(id);
    for (const id of viewStates.keys()) if (!ids.has(id)) viewStates.delete(id);
    for (const listener of listeners) listener();
  };

  /** The groups with `group` collapsed or expanded. */
  const withCollapsed = (group: string | undefined, collapsed: boolean) =>
    view.groups.map((each) => (each.id !== group || Boolean(each.collapsed) === collapsed ? each : collapsed ? { ...each, collapsed: true as const } : { id: each.id, name: each.name, color: each.color }));

  const activateLocally = (active: string | null, tabs: DocumentRecord[], revision: number) => {
    // The shown tab never hides: its group expands, as main expands it when it hears (ADR-043).
    const group = (tabs as TabView[]).find((tab) => tab.id === active)?.group;
    set({ revision, tabs, active, groups: withCollapsed(group, false) });
    if (!active) return;
    reporting++;
    void api.activated(active).finally(() => reporting--);
  };

  const closeNow = (id: string) => {
    const index = view.tabs.findIndex((tab) => tab.id === id);
    if (index < 0) return;
    // Gone at once: a quick second close acts on what is shown now. Main hears of the close
    // before the next activation, so its snapshot for that one no longer has the tab.
    void api.close(id);
    const tabs = view.tabs.filter((tab) => tab.id !== id);
    if (id === view.active) {
      const next = view.tabs[index + 1] ?? view.tabs[index - 1];
      activateLocally(next?.id ?? null, tabs, view.revision);
    } else {
      set({ tabs });
    }
  };
  let closeGuard: ((id: string) => Promise<boolean>) | null = null;

  const demote = (ids: string[]) => {
    const rendered = new Set(view.rendered);
    // A tab with unsaved changes stays: its editor is where they are (ADR-013).
    for (const id of ids) if (id !== view.active && !view.statuses.get(id)?.dirty) rendered.delete(id);
    set({ rendered });
  };

  const reread = (id: string) => {
    if (!view.tabs.some((tab) => tab.id === id)) return;
    set({ reads: new Map(view.reads).set(id, (view.reads.get(id) ?? 0) + 1) });
  };

  /** Main says a tab's file changed since the page read it: read it again, and mark it if it isn't shown. */
  const stale = (id: string) => {
    if (id !== view.active && view.tabs.some((tab) => tab.id === id) && !view.updated.has(id)) set({ updated: new Set(view.updated).add(id) });
    reread(id);
  };

  /** Main asks a tab to go to a place: its document takes it when it shows (it may not yet exist here). */
  const goTo = ({ id, place }: { id: string; place: Place }) => {
    places.set(id, { place, token: ++placeTokens });
    for (const listener of listeners) listener();
  };

  const apply = (snapshot: TabSnapshot) => {
    if (snapshot.revision <= view.revision) return;
    const ids = snapshot.tabs.map((tab) => tab.id);
    // Main holds each tab's zoom and width, and the last position it heard of: what a restored tab starts from.
    const zooms = new Map(snapshot.tabs.flatMap((tab) => (tab.zoom ? [[tab.id, tab.zoom] as const] : [])));
    const widths = new Map(snapshot.tabs.flatMap((tab) => (tab.width ? [[tab.id, tab.width] as const] : [])));
    const crashed = new Set(snapshot.tabs.flatMap((tab) => (tab.crashed ? [tab.id] : [])));
    for (const tab of snapshot.tabs) {
      if (tab.position && !positions.has(tab.id)) positions.set(tab.id, tab.position);
      if (tab.anchor && !positions.has(tab.id)) anchors.set(tab.id, tab.anchor);
      else anchors.delete(tab.id);
      // Main's is the entry the tab shows now: after a navigation, another entry's.
      viewStates.set(tab.id, {
        ...(tab.view ? { view: tab.view } : {}),
        ...(tab.follow ? { follow: tab.follow } : {}),
        ...(tab.ratio ? { ratio: tab.ratio } : {}),
        ...(tab.table ? { table: tab.table } : {}),
        ...(tab.compare ? { compare: tab.compare } : {}),
      });
    }
    view = { ...view, zooms, widths, crashed, notesPanel: snapshot.notesPanel === true, groups: snapshot.groups ?? [] };
    if (wanted && ids.includes(wanted)) {
      const id = wanted;
      wanted = null;
      activateLocally(id, snapshot.tabs, snapshot.revision);
    } else if (reporting === 0 && snapshot.active && snapshot.active !== view.active && ids.includes(snapshot.active)) {
      // Main showed a tab itself (a launch's file, the settings tab), and has heard every choice made here.
      set({ revision: snapshot.revision, tabs: snapshot.tabs, active: snapshot.active });
    } else if (view.active && ids.includes(view.active)) {
      set({ revision: snapshot.revision, tabs: snapshot.tabs });
    } else if (snapshot.active && ids.includes(snapshot.active)) {
      set({ revision: snapshot.revision, tabs: snapshot.tabs, active: snapshot.active });
    } else {
      // The active tab went away: take the one now in its place, or the last.
      const at = view.active ? view.tabs.findIndex((tab) => tab.id === view.active) : 0;
      const next = snapshot.tabs[clamp(at, 0, snapshot.tabs.length - 1)]?.id ?? null;
      activateLocally(next, snapshot.tabs, snapshot.revision);
    }
  };

  const store: TabStore = {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => view,
    async start() {
      unsubscribe = [api.onChanged(apply), api.onDemote(demote), api.onStale(stale), api.onGoTo(goTo), api.onDragging((dragging) => set({ dragging }))];
      apply(await api.snapshot());
    },
    stop() {
      for (const stop of unsubscribe) stop();
      unsubscribe = [];
      for (const timer of reloadTimers.values()) clearTimeout(timer);
      reloadTimers.clear();
    },
    activate(id) {
      if (id === view.active || !view.tabs.some((tab) => tab.id === id)) return;
      activateLocally(id, view.tabs, view.revision);
    },
    setCloseGuard(next) {
      closeGuard = next;
    },
    close(id) {
      if (closeGuard && view.statuses.get(id)?.dirty) {
        void closeGuard(id).then((agreed) => agreed && closeNow(id));
        return;
      }
      closeNow(id);
    },
    async closeOthers(id) {
      if (!view.tabs.some((tab) => tab.id === id)) return;
      store.activate(id);
      const guard = closeGuard;
      const others = view.tabs.filter((tab) => tab.id !== id && !tab.pinned).map((tab) => tab.id);
      const unsaved = guard ? others.filter((other) => view.statuses.get(other)?.dirty) : [];
      for (const other of others) if (!unsaved.includes(other)) closeNow(other);
      for (const other of unsaved) {
        if (!view.tabs.some((tab) => tab.id === other)) continue;
        store.activate(other);
        if (!(await guard!(other))) break;
        closeNow(other);
      }
      store.activate(id);
    },
    move(id, position, group) {
      void (group === undefined ? api.move(id, position) : api.move(id, position, group));
    },
    moveGroup(group, position) {
      void api.groupMove(group, position);
    },
    pin(id, pinned) {
      void api.pin(id, pinned);
    },
    createGroup(ids, name) {
      return api.groupCreate(ids, name);
    },
    renameGroup(group, name) {
      set({ groups: view.groups.map((each) => (each.id === group ? { ...each, name: name.trim() } : each)) });
      void api.groupRename(group, name);
    },
    collapseGroup(group, collapsed) {
      if (collapsed && shownTab(view)?.group === group) {
        const instead = showInstead(view.tabs, view.groups, group);
        if (instead === null) return false;
        store.activate(instead);
      }
      set({ groups: withCollapsed(group, collapsed) });
      void api.groupCollapse(group, collapsed);
      return true;
    },
    moved(id, position) {
      positions.set(id, position);
      void api.position(id, position);
    },
    positionOf: (id) => positions.get(id) ?? null,
    anchorOf: (id) => (positions.has(id) ? null : (anchors.get(id) ?? null)),
    placeOf: (id) => places.get(id) ?? null,
    placeTaken(id, token) {
      if (places.get(id)?.token === token) places.delete(id);
    },
    viewStateOf: (id) => viewStates.get(id) ?? {},
    setViewState(id, state) {
      if (JSON.stringify(viewStates.get(id) ?? {}) === JSON.stringify(state)) return;
      viewStates.set(id, state);
      void api.viewState(id, state);
    },
    renderAgain(id, view) {
      if (view) store.setViewState(id, { ...store.viewStateOf(id), view });
      return api.renderAgain(id);
    },
    reread,
    setStatus(id, status) {
      const current = view.statuses.get(id);
      if (current && JSON.stringify(current) === JSON.stringify(status)) return;
      set({ statuses: new Map(view.statuses).set(id, status) });
    },
    zoom(id, direction) {
      const zooms = new Map(view.zooms);
      const next = zoomStep(zooms.get(id) ?? 1, direction);
      if (next === 1) zooms.delete(id);
      else zooms.set(id, next);
      set({ zooms });
      void api.zoom(id, next);
    },
    width(id, direction, setting) {
      const widths = new Map(view.widths);
      const next = widthStep(widths.get(id) ?? null, setting, direction);
      if (next === null) widths.delete(id);
      else widths.set(id, next);
      set({ widths });
      void api.width(id, next);
    },
    reloaded(id) {
      clearTimeout(reloadTimers.get(id));
      reloadTimers.set(
        id,
        setTimeout(() => {
          reloadTimers.delete(id);
          const reloaded = new Set(view.reloaded);
          reloaded.delete(id);
          set({ reloaded });
        }, RELOADED_MS),
      );
      if (!view.reloaded.has(id)) set({ reloaded: new Set(view.reloaded).add(id) });
    },
    dragStarted(id, token) {
      ownDrag = { id, token };
      holding = id;
      void api.dragStart(id, token).catch(ignoreFailure);
    },
    groupDragStarted(group, token) {
      ownDrag = { id: group, token };
      holding = null;
      void api.groupDragStart(group, token).catch(ignoreFailure);
    },
    draggedHere(token) {
      return ownDrag?.token === token ? ownDrag.id : null;
    },
    held() {
      return holding;
    },
    dragEnded(id, outside) {
      holding = null;
      void api.dragEnd(id, outside).catch(ignoreFailure);
    },
    // Main names the tab it handed over (ADR-022); its snapshot may come first.
    adopt(token, position) {
      void api.adopt(token, position).then(show);
    },
    reopenClosed() {
      void api.reopenClosed().then(show);
    },
    reopenClosedTab(id) {
      void api.reopenClosedTab(id).then(show);
    },
  };
  return store;
}
