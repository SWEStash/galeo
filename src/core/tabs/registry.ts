import type { DocumentRecord } from '../../shared/documents';
import { ACCENTS } from '../../shared/accents';
import { ANCHOR_MAX, GROUP_NAME_MAX, PLACE_LINE_MAX, type Place, type ReaderWidth, type ScrollAnchor, type TabGroup, type TabSnapshot, type TabView, type TabViewState } from '../../shared/tabs';
import type { WhatwgEncoding } from '../text/decode';
import { clamp } from '../../shared/math';

/**
 * A place in a tab's history: a file, where a link pointed in it (an anchor, or the top), and
 * where the reader last was, once the window has said.
 */
export interface HistoryEntry {
  path: string;
  anchor: string | null;
  position?: ScrollAnchor;
  /** The encoding the reader chose for this file ("Reopen with encoding…"). */
  encoding?: WhatwgEncoding;
  /** The view the reader chose, whether a log follows its end, and where a split's divider is. */
  view?: TabViewState['view'];
  follow?: true;
  ratio?: number;
  /** The reader's table options (ADR-021). */
  table?: TabViewState['table'];
  /** Change marks against the last commit (ADR-040). */
  compare?: 'head';
  /**
   * The reader handed this file over (command line, Files, a second launch) or confirmed editing
   * it: Ctrl+E edits it without asking (ADR-015). Main only; never in a snapshot.
   */
  chosen?: true;
}

interface Stored {
  id: string;
  window: number;
  entries: HistoryEntry[];
  index: number;
  zoom?: number;
  /** Its own reader width; absent while it follows the setting. */
  width?: ReaderWidth;
  /** The window's settings tab: no file, never in the session. */
  settings?: true;
  /** It was rendering when its window's renderer crashed: not rendered again until the reader asks. */
  crashed?: true;
  /** Pinned: kept in the block at the start of its window's order, never hibernated on its own. */
  pinned?: true;
  /** Its tab group's id (ADR-043): never with `pinned` or `settings`. */
  group?: string;
}

/** A tab as a session keeps it: its history, where in it, its zoom (absent at 100 %), reader width and pin. */
interface TabState {
  entries: HistoryEntry[];
  index: number;
  zoom?: number;
  /** Its own reader width; absent while it follows the setting. */
  width?: ReaderWidth;
  pinned?: true;
  /** Its group, as an index into the window's `groups` (ADR-043). */
  group?: number;
}

/** A tab group as a session keeps it (ADR-043): ids aren't kept, as tab ids aren't. */
interface GroupState {
  name: string;
  color: string;
  collapsed?: true;
}

/** A window's tabs as a session keeps them, and which was shown. */
export interface WindowState {
  tabs: TabState[];
  active: number | null;
  /** The notes panel is open (ADR-041). */
  notesPanel?: true;
  /** Its tab groups (ADR-043), in the order their tabs come. */
  groups?: GroupState[];
}

interface Closed {
  /** The id it had while open: tab search reopens it by this id. */
  id: string;
  entries: HistoryEntry[];
  index: number;
  position: number;
  zoom?: number;
  /** Its own reader width; absent while it follows the setting. */
  width?: ReaderWidth;
  pinned?: true;
  /** The group it was in: reopened beside it, it goes back in (ADR-043). */
  group?: string;
  /** When it closed, on the registry's own clock (`stamp`). */
  at: number;
}

/** How many closed tabs per window Ctrl+Shift+T can bring back. */
const CLOSED_DEPTH = 25;
/** History entries a tab keeps; the oldest go first. Sessions hold this many (their schema says so too). */
export const HISTORY_DEPTH = 50;

/**
 * The tabs open in each window, as main knows them (ADR-002): which exist, their order and the
 * window they belong to. Reads go through a tab, so a window can only read what was opened for it.
 * Each tab keeps its own back/forward history. Every change bumps the window's revision, so the
 * window's mirror can tell a newer snapshot from a stale one. Pinned tabs form a block at the start
 * of the order: a tab enters, moves and leaves within its own block. Tab groups (ADR-043) keep their tabs
 * next to each other, after the pinned block; a group with no tabs is gone.
 */
export class TabRegistry {
  private readonly records = new Map<string, Stored>();
  private readonly order = new Map<number, string[]>();
  private readonly active = new Map<number, string>();
  private readonly closed = new Map<number, Closed[]>();
  private readonly revisions = new Map<number, number>();
  /** Windows whose notes panel is open (ADR-041): kept with their tabs. */
  private readonly notesPanels = new Set<number>();
  /** Each window's tab groups by id (ADR-043). */
  private readonly groups = new Map<number, Map<string, Omit<TabGroup, 'id'>>>();
  private clock = 0;

  /** `onChange` hears the window whose tabs changed, once per change, so main can push a snapshot. */
  constructor(
    private readonly randomId: () => string,
    private readonly onChange: (window: number) => void = () => {},
  ) {}

  /**
   * Opens `path` (at `anchor`) after the tab `after` (null: first), else the active one, else at the end.
   * With `from`, a link in that tab opened it: it goes right after it, in its group (ADR-043). Any other
   * tab is loose, and never lands inside a group.
   */
  open(path: string, window: number, anchor: string | null = null, after?: string | null, from?: string): DocumentRecord {
    const order = this.orderOf(window);
    const source = from === undefined ? undefined : this.owned(from, window);
    if (source?.group) return this.insert(window, [{ path, anchor }], 0, order.indexOf(source.id) + 1, false, false, source.group);
    if (after === null) return this.insert(window, [{ path, anchor }], 0, 0);
    const next = (after !== undefined && order.includes(after) ? after : undefined) ?? this.active.get(window);
    const position = next === undefined ? order.length : order.indexOf(next) + 1;
    return this.insert(window, [{ path, anchor }], 0, position);
  }

  get(id: string, window: number): DocumentRecord | undefined {
    const record = this.owned(id, window);
    return record && recordOf(record);
  }

  /** The window's tab showing `path` now (its current history entry), if any. */
  find(path: string, window: number): DocumentRecord | undefined {
    const id = (this.order.get(window) ?? []).find((each) => {
      const record = this.records.get(each)!;
      return !record.settings && record.entries[record.index]!.path === path;
    });
    return id === undefined ? undefined : recordOf(this.records.get(id)!);
  }

  list(window: number): DocumentRecord[] {
    return (this.order.get(window) ?? []).map((id) => recordOf(this.records.get(id)!));
  }

  snapshot(window: number): TabSnapshot {
    const tabs = (this.order.get(window) ?? []).map((id): TabView => {
      const record = this.records.get(id)!;
      const { anchor, position, view, follow, ratio, table, compare } = record.entries[record.index]!;
      return {
        ...recordOf(record),
        ...(record.zoom ? { zoom: record.zoom } : {}),
        ...(record.width ? { width: record.width } : {}),
        ...(position ? { position } : {}),
        // Where a link pointed, until the page has a place of its own: a tab a link opened lands there.
        ...(anchor && !position ? { anchor } : {}),
        ...(view ? { view } : {}),
        ...(follow ? { follow } : {}),
        ...(ratio ? { ratio } : {}),
        ...(table ? { table } : {}),
        ...(compare ? { compare } : {}),
        ...(record.crashed ? { crashed: true as const } : {}),
        ...(record.pinned ? { pinned: true as const } : {}),
        ...(record.group ? { group: record.group } : {}),
      };
    });
    const groups = this.groupList(window);
    return {
      revision: this.revisions.get(window) ?? 0,
      active: this.active.get(window) ?? null,
      tabs,
      ...(this.notesPanels.has(window) ? { notesPanel: true as const } : {}),
      ...(groups.length > 0 ? { groups } : {}),
    };
  }

  /** The window's tabs for the session file: history, positions, encodings, zoom, reader width (ADR-005). */
  exportWindow(window: number): WindowState {
    const order = (this.order.get(window) ?? []).filter((id) => !this.records.get(id)!.settings);
    const active = this.active.get(window);
    const shown = active === undefined ? -1 : order.indexOf(active);
    const groups = this.groupList(window);
    const groupIndex = new Map(groups.map((group, index) => [group.id, index]));
    return {
      active: shown < 0 ? null : shown,
      tabs: order.map((id) => {
        const { entries, index, zoom, width, pinned, group } = this.records.get(id)!;
        return {
          entries: entries.map((entry) => ({ ...entry })),
          index,
          ...(zoom ? { zoom } : {}),
          ...(width ? { width } : {}),
          ...(pinned ? { pinned } : {}),
          ...(group ? { group: groupIndex.get(group)! } : {}),
        };
      }),
      ...(this.notesPanels.has(window) ? { notesPanel: true as const } : {}),
      ...(groups.length > 0 ? { groups: groups.map(({ id: _id, ...group }) => group) } : {}),
    };
  }

  /** Shows the window's settings tab, opening it after the shown tab if it isn't open yet. */
  openSettings(window: number): DocumentRecord {
    const order = this.orderOf(window);
    const existing = order.find((id) => this.records.get(id)!.settings);
    const active = this.active.get(window);
    const record =
      existing === undefined
        ? this.insert(window, [{ path: '', anchor: null }], 0, active === undefined ? order.length : order.indexOf(active) + 1, true)
        : recordOf(this.records.get(existing)!);
    this.activate(record.id, window);
    return record;
  }

  /** Opens a session's tabs in a window, after any it has, under new ids; the saved active one is active. */
  restoreWindow(window: number, state: WindowState): DocumentRecord[] {
    // Its groups under new ids; a group no tab names is dropped below, and a group's tabs are put together.
    const ids = (state.groups ?? []).map((group) => this.addGroup(window, group.name, group.color, group.collapsed === true));
    const restored = state.tabs.map((tab) => {
      const record = this.insert(window, tab.entries.map((entry) => ({ ...entry })), tab.index, this.orderOf(window).length, false, tab.pinned);
      this.keepLook(record.id, tab);
      const group = tab.group === undefined || tab.pinned ? undefined : ids[tab.group];
      if (group !== undefined) this.records.get(record.id)!.group = group;
      return record;
    });
    this.gather(window);
    this.prune(window);
    const active = state.active === null ? undefined : restored[state.active];
    if (active) this.activate(active.id, window);
    if (state.notesPanel) this.notesPanels.add(window);
    return restored;
  }

  /** The tab's zoom (1 is 100 %); part of the snapshot, so the window's mirror follows it. */
  setZoom(id: string, window: number, zoom: number): boolean {
    const record = this.owned(id, window);
    if (!record) return false;
    if (zoom === 1) delete record.zoom;
    else record.zoom = zoom;
    this.changed(window);
    return true;
  }

  /** The tab's own reader width, or null to follow the setting again; part of the snapshot, like zoom. */
  setWidth(id: string, window: number, width: ReaderWidth | null): boolean {
    const record = this.owned(id, window);
    if (!record) return false;
    if (width === null) delete record.width;
    else record.width = width;
    this.changed(window);
    return true;
  }

  /** A restored or reopened tab takes back its zoom and reader width. */
  private keepLook(id: string, { zoom, width }: { zoom?: number; width?: ReaderWidth }): void {
    const record = this.records.get(id)!;
    if (zoom) record.zoom = zoom;
    if (width) record.width = width;
  }

  /**
   * Pins or unpins the tab: a pinned tab goes to the end of the pinned block, an unpinned one to just
   * after it. Never the settings tab.
   */
  setPinned(id: string, window: number, pinned: boolean): boolean {
    const record = this.owned(id, window);
    if (!record || record.settings) return false;
    if (Boolean(record.pinned) === pinned) return true;
    const order = this.orderOf(window);
    order.splice(order.indexOf(id), 1);
    if (pinned) {
      record.pinned = true;
      // A pinned tab is never in a group (ADR-043).
      delete record.group;
      this.prune(window);
    } else delete record.pinned;
    order.splice(this.fit(window, this.pinnedCount(window), pinned), 0, id);
    this.changed(window);
    return true;
  }

  pinned(id: string, window: number): boolean {
    return this.owned(id, window)?.pinned === true;
  }

  /** The window says it shows `id` now (it activates tabs itself, then reports it). */
  activate(id: string, window: number): boolean {
    const record = this.owned(id, window);
    if (!record) return false;
    // The shown tab never hides: its group expands (ADR-043).
    const group = record.group === undefined ? undefined : this.groups.get(window)?.get(record.group);
    if (group) delete group.collapsed;
    this.active.set(window, id);
    this.changed(window);
    return true;
  }

  close(id: string, window: number): boolean {
    const record = this.owned(id, window);
    if (!record) return false;
    const order = this.orderOf(window);
    const position = order.indexOf(id);
    order.splice(position, 1);
    this.records.delete(id);
    if (this.active.get(window) === id) this.active.delete(window);
    if (record.settings) {
      this.changed(window);
      return true;
    }
    const closed = this.closed.get(window) ?? [];
    closed.push({
      id,
      entries: record.entries,
      index: record.index,
      position,
      ...(record.zoom ? { zoom: record.zoom } : {}),
      ...(record.width ? { width: record.width } : {}),
      ...(record.pinned ? { pinned: true as const } : {}),
      ...(record.group ? { group: record.group } : {}),
      at: this.stamp(),
    });
    this.closed.set(window, closed.slice(-CLOSED_DEPTH));
    this.prune(window);
    this.changed(window);
    return true;
  }

  /**
   * A point on the clock closed tabs are stamped with, increasing with every call: main stamps
   * closed windows with it, so Ctrl+Shift+T can tell which closed last.
   */
  stamp(): number {
    return ++this.clock;
  }

  /** Every file the window's tabs hold, open or closed but reopenable, anywhere in their history: what change marks keep (ADR-040). */
  heldPaths(window: number): string[] {
    const open = (this.order.get(window) ?? []).flatMap((id) => this.records.get(id)!.entries);
    const closed = (this.closed.get(window) ?? []).flatMap((tab) => tab.entries);
    return [...open, ...closed].map((entry) => entry.path);
  }

  /** When the window last closed a tab it can still reopen, or null. */
  closedAt(window: number): number | null {
    return this.closed.get(window)?.at(-1)?.at ?? null;
  }

  /** The window's closed tabs it can still reopen, newest first: the id each had and the file it showed. */
  closedList(window: number): { id: string; path: string }[] {
    return (this.closed.get(window) ?? []).map((tab) => ({ id: tab.id, path: tab.entries[tab.index]!.path })).reverse();
  }

  /** Brings back the window's most recently closed tab, where it was, under a new id. */
  reopenClosed(window: number): DocumentRecord | null {
    const tab = this.closed.get(window)?.pop();
    return tab ? this.bringBack(window, tab) : null;
  }

  /** Brings back one of the window's closed tabs (by the id it had), where it was, under a new id. */
  reopenClosedById(window: number, id: string): DocumentRecord | null {
    const closed = this.closed.get(window) ?? [];
    const at = closed.findIndex((tab) => tab.id === id);
    return at === -1 ? null : this.bringBack(window, closed.splice(at, 1)[0]!);
  }

  private bringBack(window: number, tab: Closed): DocumentRecord {
    // Back in its group if the group is still there and its place is beside it; else loose (ADR-043).
    const group = tab.group !== undefined && this.groups.get(window)?.has(tab.group) && this.besideGroup(window, tab.position, tab.group) ? tab.group : undefined;
    const record = this.insert(window, tab.entries, tab.index, tab.position, false, tab.pinned, group);
    this.keepLook(record.id, tab);
    return record;
  }

  /**
   * Moves the tab to `position` in its window's order, clamped to the ends of its block (pinned or not).
   * It ends up in `group` (null: none), placed inside that group or outside every group (ADR-043); left
   * out, it stays in its own.
   */
  move(id: string, window: number, position: number, group: string | null = this.records.get(id)?.group ?? null): boolean {
    const record = this.owned(id, window);
    if (!record) return false;
    if (group !== null && (record.pinned || record.settings || !this.groups.get(window)?.has(group))) return false;
    const order = this.orderOf(window);
    order.splice(order.indexOf(id), 1);
    if (group === null) delete record.group;
    else record.group = group;
    order.splice(this.fit(window, position, record.pinned === true, record.group), 0, id);
    this.prune(window);
    this.changed(window);
    return true;
  }

  /**
   * Moves a whole group, its tabs together and in order, to `position` in the window's order counted without
   * them (ADR-043): a loose place, so just after any group it would fall inside, and never in the pinned block.
   */
  moveGroup(window: number, group: string, position: number): boolean {
    const run = this.runOf(window, group);
    if (!run) return false;
    const order = this.orderOf(window);
    const ids = order.splice(run.start, run.end - run.start);
    order.splice(this.fit(window, position, false), 0, ...ids);
    this.changed(window);
    return true;
  }

  /**
   * Moves the tab, as it is and under its id, to `position` in another window, shown there (ADR-019).
   * Not a close: the window it left can't reopen it. Never the settings tab. A pinned tab stays pinned.
   */
  transfer(id: string, from: number, to: number, position: number): boolean {
    const record = this.owned(id, from);
    if (!record || record.settings || from === to) return false;
    const source = this.orderOf(from);
    source.splice(source.indexOf(id), 1);
    if (this.active.get(from) === id) this.active.delete(from);
    record.window = to;
    // A single tab moved to another window leaves its group (ADR-043).
    delete record.group;
    this.prune(from);
    const target = this.orderOf(to);
    target.splice(this.fit(to, position, record.pinned === true), 0, id);
    this.active.set(to, id);
    this.changed(from);
    this.changed(to);
    return true;
  }

  /** Moves the tab to `entry`, dropping any forward history. A link within the same file keeps its choice. */
  navigate(id: string, window: number, entry: HistoryEntry): boolean {
    const record = this.owned(id, window);
    if (!record) return false;
    const { chosen: _chosen, ...next } = entry;
    const current = record.entries[record.index]!;
    const kept = current.chosen && current.path === entry.path ? { chosen: true as const } : {};
    record.entries = [...record.entries.slice(0, record.index + 1), { ...next, ...kept }].slice(-HISTORY_DEPTH);
    record.index = record.entries.length - 1;
    this.changed(window);
    return true;
  }

  /** Whether the reader handed over, or confirmed, the file the tab shows now (ADR-015). */
  chosen(id: string, window: number): boolean {
    const record = this.owned(id, window);
    return record?.entries[record.index]!.chosen === true;
  }

  /** The file the tab shows now is the reader's choice; false for a tab the window doesn't have. */
  markChosen(id: string, window: number): boolean {
    const record = this.owned(id, window);
    if (!record) return false;
    const entry = record.entries[record.index]!;
    if (entry.chosen) return true;
    entry.chosen = true;
    this.changed(window);
    return true;
  }

  /** Where the reader is in the tab's current entry. Not a change: no revision, no snapshot. */
  setPosition(id: string, window: number, position: ScrollAnchor): boolean {
    const record = this.owned(id, window);
    if (!record) return false;
    record.entries[record.index]!.position = position;
    return true;
  }

  /**
   * Where the tab is to start (`path:42`, `path#heading`; #88): a page that loads after this starts
   * there; one already showing the tab hears it from main. A line's column is the page's alone.
   */
  placeAt(id: string, window: number, place: Place): boolean {
    const record = this.owned(id, window);
    if (!record) return false;
    const entry = record.entries[record.index]!;
    // Within what a saved session holds (SR-17): a session past them would fail to load.
    if ('anchor' in place) {
      if (place.anchor.length > ANCHOR_MAX) return true;
      entry.anchor = place.anchor;
      delete entry.position;
    } else entry.position = { line: Math.min(place.line, PLACE_LINE_MAX), offset: 0, heading: null, fraction: 0 };
    return true;
  }

  /** How the reader shows the tab's current entry. Not a change either: the session keeps it. */
  setViewState(id: string, window: number, state: TabViewState): boolean {
    const record = this.owned(id, window);
    if (!record) return false;
    const entry = record.entries[record.index]!;
    delete entry.view;
    delete entry.follow;
    delete entry.ratio;
    delete entry.table;
    delete entry.compare;
    if (state.view) entry.view = state.view;
    if (state.compare) entry.compare = state.compare;
    if (state.follow) entry.follow = true;
    if (state.ratio) entry.ratio = state.ratio;
    if (state.table) entry.table = { ...state.table };
    return true;
  }

  position(id: string, window: number): ScrollAnchor | null {
    const record = this.owned(id, window);
    return record?.entries[record.index]!.position ?? null;
  }

  /** Chooses how the entry's file is decoded; null goes back to detecting it. */
  setEncoding(id: string, window: number, encoding: WhatwgEncoding | null): boolean {
    const record = this.owned(id, window);
    if (!record) return false;
    const entry = record.entries[record.index]!;
    if (encoding) entry.encoding = encoding;
    else delete entry.encoding;
    this.changed(window);
    return true;
  }

  encoding(id: string, window: number): WhatwgEncoding | null {
    const record = this.owned(id, window);
    return record?.entries[record.index]!.encoding ?? null;
  }

  /** Whether the tab has a page to go back or forward to. */
  history(id: string, window: number): { back: boolean; forward: boolean } {
    const record = this.owned(id, window);
    return { back: record !== undefined && record.index > 0, forward: record !== undefined && record.index < record.entries.length - 1 };
  }

  back(id: string, window: number): HistoryEntry | null {
    return this.step(id, window, -1);
  }

  forward(id: string, window: number): HistoryEntry | null {
    return this.step(id, window, 1);
  }

  /** The window's notes panel opened or closed (ADR-041): its session keeps it. */
  setNotesPanel(window: number, open: boolean): void {
    if (this.notesPanels.has(window) === open) return;
    if (open) this.notesPanels.add(window);
    else this.notesPanels.delete(window);
    this.changed(window);
  }

  /**
   * Makes a group of the tabs `ids` (ADR-043), named `name` and coloured by the next accent in turn: it
   * sits where the first of them is, and the others follow it in order. Null when a name or tab is refused
   * (a pinned tab, the settings tab, one not in the window).
   */
  createGroup(window: number, ids: readonly string[], name: string): string | null {
    const named = groupName(name);
    const records = ids.map((id) => this.owned(id, window));
    if (named === null || records.length === 0 || records.some((record) => !record || record.pinned || record.settings)) return null;
    const order = this.orderOf(window);
    const sorted = [...new Set(ids)].sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const group = this.addGroup(window, named, ACCENTS[(this.groups.get(window)?.size ?? 0) % ACCENTS.length]!.name, false);
    // The first stays where it is, unless that is inside another group: then just after that group.
    const first = sorted[0]!;
    const at = order.indexOf(first);
    order.splice(at, 1);
    delete this.records.get(first)!.group;
    order.splice(this.fit(window, at, false), 0, first);
    this.records.get(first)!.group = group;
    for (const id of sorted.slice(1)) {
      order.splice(order.indexOf(id), 1);
      this.records.get(id)!.group = group;
      order.splice(this.runOf(window, group)!.end, 0, id);
    }
    this.prune(window);
    this.changed(window);
    return group;
  }

  /** Puts the tab at the end of `group`. */
  addToGroup(id: string, window: number, group: string): boolean {
    const run = this.runOf(window, group);
    return run !== null && this.move(id, window, run.end, group);
  }

  /**
   * Puts each loose, unpinned file tab that `names` names (by tab id) in the window's group of that name,
   * making the group when there is none (ADR-043: Group tabs by folder). Returns how many tabs it grouped.
   */
  groupByNames(window: number, names: ReadonlyMap<string, string>): number {
    const wanted = new Map<string, string[]>();
    for (const tab of this.snapshot(window).tabs) {
      const name = names.get(tab.id);
      if (name === undefined || tab.group || tab.pinned || tab.kind === 'settings') continue;
      wanted.set(name, [...(wanted.get(name) ?? []), tab.id]);
    }
    let grouped = 0;
    for (const [name, ids] of wanted) {
      const existing = this.snapshot(window).groups?.find((group) => group.name === name);
      if (existing) grouped += ids.filter((id) => this.addToGroup(id, window, existing.id)).length;
      else if (this.createGroup(window, ids, name) !== null) grouped += ids.length;
    }
    return grouped;
  }

  /** Takes the tab out of its group, to just after it. */
  removeFromGroup(id: string, window: number): boolean {
    const group = this.owned(id, window)?.group;
    if (group === undefined) return false;
    // Its group's end once it is out of the order.
    return this.move(id, window, this.runOf(window, group)!.end - 1, null);
  }

  renameGroup(window: number, group: string, name: string): boolean {
    const stored = this.groups.get(window)?.get(group);
    const named = groupName(name);
    if (!stored || named === null) return false;
    stored.name = named;
    this.changed(window);
    return true;
  }

  /** Colours the group with an accent, by its name; any other colour is refused. */
  recolorGroup(window: number, group: string, color: string): boolean {
    const stored = this.groups.get(window)?.get(group);
    if (!stored || !ACCENTS.some((accent) => accent.name === color)) return false;
    stored.color = color;
    this.changed(window);
    return true;
  }

  /** Collapses or expands the group: its tabs hide from the bar and the list, and stay open (ADR-043). */
  setGroupCollapsed(window: number, group: string, collapsed: boolean): boolean {
    const stored = this.groups.get(window)?.get(group);
    if (!stored) return false;
    if (collapsed) stored.collapsed = true;
    else delete stored.collapsed;
    this.changed(window);
    return true;
  }

  /** Ends the group: its tabs stay where they are, loose. */
  ungroup(window: number, group: string): boolean {
    const groups = this.groups.get(window);
    if (!groups?.has(group)) return false;
    for (const id of this.orderOf(window)) {
      const record = this.records.get(id)!;
      if (record.group === group) delete record.group;
    }
    groups.delete(group);
    this.changed(window);
    return true;
  }

  closeWindow(window: number): void {
    this.notesPanels.delete(window);
    this.groups.delete(window);
    for (const id of this.order.get(window) ?? []) this.records.delete(id);
    this.order.delete(window);
    this.active.delete(window);
    this.closed.delete(window);
    this.changed(window);
  }

  private insert(window: number, entries: HistoryEntry[], index: number, position: number, settings = false, pinned = false, group?: string): DocumentRecord {
    let id = this.randomId();
    while (this.records.has(id)) id = this.randomId();
    const placed = this.fit(window, position, pinned, group);
    const record: Stored = {
      id,
      window,
      entries,
      index,
      ...(settings ? { settings: true as const } : {}),
      ...(pinned ? { pinned: true as const } : {}),
      ...(group ? { group } : {}),
    };
    this.records.set(id, record);
    this.orderOf(window).splice(placed, 0, id);
    this.changed(window);
    return recordOf(record);
  }

  /** The tab was rendering when its window's renderer crashed (ADR-002). */
  markCrashed(id: string, window: number): boolean {
    const record = this.owned(id, window);
    if (!record) return false;
    record.crashed = true;
    this.changed(window);
    return true;
  }

  /** The reader asked to render the tab again. */
  clearCrashed(id: string, window: number): boolean {
    const record = this.owned(id, window);
    if (!record) return false;
    delete record.crashed;
    this.changed(window);
    return true;
  }

  private step(id: string, window: number, step: -1 | 1): HistoryEntry | null {
    const record = this.owned(id, window);
    const target = record && record.entries[record.index + step];
    if (!record || !target) return null;
    record.index += step;
    this.changed(window);
    return { ...target };
  }

  /** How many tabs the window's pinned block holds. */
  private pinnedCount(window: number): number {
    return this.orderOf(window).filter((id) => this.records.get(id)!.pinned).length;
  }

  /**
   * Where a tab not in the order goes, for `position`: clamped to its block (pinned or not), then inside
   * `group`'s tabs, or, without one, never between two tabs of a group: just after it (ADR-043).
   */
  private fit(window: number, position: number, pinned: boolean, group?: string): number {
    const block = this.pinnedCount(window);
    if (pinned) return clamp(position, 0, block);
    const placed = clamp(position, block, this.orderOf(window).length);
    if (group !== undefined) {
      const run = this.runOf(window, group);
      return run ? clamp(placed, run.start, run.end) : placed;
    }
    for (const run of this.runs(window)) if (run.start < placed && placed < run.end) return run.end;
    return placed;
  }

  /** Whether a tab at `position` would sit inside or at either end of `group`'s tabs. */
  private besideGroup(window: number, position: number, group: string): boolean {
    const run = this.runOf(window, group);
    return run !== null && position >= run.start && position <= run.end;
  }

  /** Where `group`'s tabs are in the window's order (`end` is just after the last), or null without any. */
  private runOf(window: number, group: string): { start: number; end: number } | null {
    const order = this.orderOf(window);
    const start = order.findIndex((id) => this.records.get(id)!.group === group);
    if (start < 0) return null;
    let end = start;
    while (end < order.length && this.records.get(order[end]!)!.group === group) end += 1;
    return { start, end };
  }

  /** Every group's run of tabs, in order. */
  private runs(window: number): { group: string; start: number; end: number }[] {
    const order = this.orderOf(window);
    const found: { group: string; start: number; end: number }[] = [];
    order.forEach((id, index) => {
      const group = this.records.get(id)!.group;
      if (group === undefined) return;
      const last = found.at(-1);
      if (last?.group === group && last.end === index) last.end = index + 1;
      else found.push({ group, start: index, end: index + 1 });
    });
    return found;
  }

  /** The window's groups, in the order their tabs come. */
  private groupList(window: number): TabGroup[] {
    const groups = this.groups.get(window);
    if (!groups) return [];
    return this.runs(window).map(({ group }) => ({ id: group, ...groups.get(group)! }));
  }

  /** Puts each group's tabs together, after its first tab, keeping their order (a session edited by hand). */
  private gather(window: number): void {
    const order = this.orderOf(window);
    const placed = new Set<string>();
    const next: string[] = [];
    for (const id of order) {
      const group = this.records.get(id)!.group;
      if (group === undefined) next.push(id);
      else if (!placed.has(group)) {
        placed.add(group);
        next.push(...order.filter((each) => this.records.get(each)!.group === group));
      }
    }
    order.splice(0, order.length, ...next);
  }

  /** Drops the window's groups no tab is in any more. */
  private prune(window: number): void {
    const groups = this.groups.get(window);
    if (!groups) return;
    const used = new Set(this.orderOf(window).map((id) => this.records.get(id)!.group));
    for (const id of groups.keys()) if (!used.has(id)) groups.delete(id);
  }

  private addGroup(window: number, name: string, color: string, collapsed: boolean): string {
    let id = this.randomId();
    while (this.records.has(id) || [...this.groups.values()].some((groups) => groups.has(id))) id = this.randomId();
    let groups = this.groups.get(window);
    if (!groups) this.groups.set(window, (groups = new Map()));
    groups.set(id, { name, color: accentName(color), ...(collapsed ? { collapsed: true as const } : {}) });
    return id;
  }

  private orderOf(window: number): string[] {
    let order = this.order.get(window);
    if (!order) this.order.set(window, (order = []));
    return order;
  }

  private changed(window: number): void {
    this.revisions.set(window, (this.revisions.get(window) ?? 0) + 1);
    this.onChange(window);
  }

  private owned(id: string, window: number): Stored | undefined {
    const record = this.records.get(id);
    return record && record.window === window ? record : undefined;
  }
}

function recordOf(record: Stored): DocumentRecord {
  return { id: record.id, path: record.entries[record.index]!.path, ...(record.settings ? { kind: 'settings' as const } : {}) };
}

/** A group's name, trimmed, or null when empty or too long (ADR-043). */
function groupName(name: string): string | null {
  const trimmed = name.trim();
  return trimmed.length === 0 || trimmed.length > GROUP_NAME_MAX ? null : trimmed;
}

/** A known accent's name; anything else (a hand-edited session) is the first. */
function accentName(color: string): string {
  return ACCENTS.some((accent) => accent.name === color) ? color : ACCENTS[0]!.name;
}
