import type { SeparatorChoice } from './csv';
import type { DocumentRecord } from './documents';
import type { FormatId, ViewMode } from './formats';

/** How the reader left a tab's document: the view they chose, and whether a log follows its end. */
export interface TabViewState {
  view?: ViewMode;
  follow?: true;
  /** The source pane's share of a split's width, when the reader moved the divider (absent at half). */
  ratio?: number;
  /** The reader's table options (ADR-021); absent ones follow the settings. */
  table?: TableOptions;
  /** Change marks against the last commit instead of the last look (ADR-040). */
  compare?: 'head';
}

/** How a tab reads its text as a table: set by the reader, kept with the tab (ADR-021). */
export interface TableOptions {
  separator?: SeparatorChoice;
  header?: boolean;
  /** A text file the reader asked to see as a table ("Show as table"). */
  asTable?: true;
}

/** The profile's table settings a tab starts from (ADR-021). */
export type TableDefaults = Required<Pick<TableOptions, 'separator' | 'header'>>;

/** A tab's reading column: a width in `ch` (40 to 200), or the whole window. */
export type ReaderWidth = number | 'full';

/**
 * A tab in a snapshot: its record, zoom (absent at 100 %), reader width (absent while it follows the
 * setting), the last position and view state main heard of.
 */
export interface TabView extends DocumentRecord, TabViewState {
  zoom?: number;
  width?: ReaderWidth;
  position?: ScrollAnchor;
  /** Where the link that opened it pointed, while it has no `position` yet. */
  anchor?: string;
  /** It was rendering when the window's renderer crashed: shown only when the reader asks (ADR-002). */
  crashed?: true;
  /** Pinned: in the block at the start of the window's tabs. */
  pinned?: true;
  /** The id of its tab group (ADR-043); its group's tabs are next to each other. */
  group?: string;
  /** File tabs, as sent to the page: the file's format and its folder as the reader sees it (`~/…`). */
  format?: FormatId;
  folder?: string;
}

/** A window's tabs as main knows them, in order. A newer `revision` replaces an older snapshot (ADR-002). */
export interface TabSnapshot {
  revision: number;
  /** The tab the window last reported active, if it's still open. */
  active: string | null;
  tabs: TabView[];
  /** The window's notes panel is open (ADR-041), as its session had it. */
  notesPanel?: true;
  /** The window's tab groups (ADR-043), in the order their tabs come; absent when it has none. */
  groups?: TabGroup[];
}

/** A tab group (ADR-043): a name the reader gave it, one of the accents by name, and whether it is collapsed. */
export interface TabGroup {
  id: string;
  name: string;
  /** An accent's name (`ACCENTS`): `Blue`, `Teal`… */
  color: string;
  collapsed?: true;
}

/** How long a group's name may be, once trimmed (ADR-043). */
export const GROUP_NAME_MAX = 60;
/** The furthest line a tab may be placed at, and the longest anchor it may keep (saved sessions hold no more). */
export const PLACE_LINE_MAX = 100_000_000;
export const ANCHOR_MAX = 8192;

/**
 * Where a tab is scrolled, as it survives a re-render (ADR-002): the first visible block's source
 * line and how far into it, else the heading above it, else the fraction of the way down.
 */
export interface ScrollAnchor {
  line: number;
  offset: number;
  heading: string | null;
  fraction: number;
}

/** Where to land in a file opened as `path:line[:column]` or `path#heading` (#88): a 1-based line, or a link anchor. */
export type Place = { line: number; column?: number } | { anchor: string };

/** A tab tab search found: the id to show or reopen it by, its file name and its folder (`~/…`). */
export interface TabHit {
  id: string;
  name: string;
  detail: string;
  /** The open tab's group (ADR-043). */
  group?: string;
}

/** Tab search's answer to `query` (UX F16): the window's open tabs, then its recently closed ones. */
export interface TabSearchResults {
  query: string;
  open: TabHit[];
  closed: TabHit[];
}
