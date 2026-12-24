// The IPC contract between main and the renderer (ADR-007, SR-11). Only names and types live
// here: main validates every request with its own schemas, and the preload builds
// `window.galeo` from `CHANNELS` and `EVENTS`, one fixed method per channel or event.
import type { DocumentContent, DocumentRecord, HeadText, ReadReply, FollowResult, HistoryResult, ImageResult, SaveResult, TaskToggleResult } from '../documents';
import type { FindAllResult } from '../find';
import type { Platform, WindowCommand } from '../keymap';
import type { SystemFont } from '../fonts';
import type { Settings, SettingSource, SettingsNotice, SettingsOverrides } from '../settings';
import type { Place, ReaderWidth, ScrollAnchor, TabSearchResults, TabSnapshot, TabViewState } from '../tabs';
import type { QuickOpenResults, QuickOpenStart } from '../quick-open';
import type { WatchState } from '../watch';
import type { Note } from '../notes';

export type { DocumentContent, DocumentRecord, ReadReply, FollowResult, HistoryResult, ImageResult, ScrollAnchor, TabSnapshot };

/** The window's resolved settings, and the config files it couldn't use (SR-17). */
export interface SettingsState {
  settings: Settings;
  notices: SettingsNotice[];
  /** The profile's session file was invalid; it was set aside and the newest valid snapshot restored (SR-17). */
  session: SettingsNotice | null;
  /** The user's CSS for documents: the global `custom.css`, then the profile's (ADR-005). */
  css: { global: string; profile: string };
  /** What every profile gets (defaults, then `settings.json`), and where each resolved value comes from. */
  shared: Settings;
  sources: Record<keyof Settings, SettingSource>;
}

/** Where a Settings tab change goes: all profiles (`settings.json`) or this one (`profile.json`). */
export type SettingsScope = 'global' | 'profile';
/** A change was written, or its file holds an invalid hand edit and was left untouched (SR-17). */
export type SettingsResult = { ok: true } | { ok: false; path: string };

/** A profile as the profile menu shows it; `running` while it has a window (ADR-005). */
export interface ProfileView {
  id: string;
  name: string;
  accent: string | null;
  running: boolean;
}

/** Another window a tab can move to (ADR-019): its profile, and the file its shown tab has (null: none). */
/** What a tab's right-click menu hands back to the page: the command it runs on that tab. */
export const TAB_MENU_CHOICES = ['close', 'close-others', 'reopen', 'move-new', 'move-to', 'pin', 'group-new', 'group-by-folder'] as const;
export type TabMenuChoice = (typeof TAB_MENU_CHOICES)[number];
/** What a tab group's menu hands back to the page (ADR-043); main recolours and ungroups itself. */
export const GROUP_MENU_CHOICES = ['collapse', 'expand', 'rename', 'close-tabs', 'group-by-folder'] as const;
export type GroupMenuChoice = (typeof GROUP_MENU_CHOICES)[number];

/** What the document's right-click menu hands back to the page: the command it runs on the shown document. */
export const DOCUMENT_MENU_CHOICES = ['back', 'forward', 'find', 'reload', 'save', 'expand-all', 'collapse-all', 'copy-json-path', 'copy-rich', 'export-pdf', 'add-note'] as const;
export type DocumentMenuChoice = (typeof DOCUMENT_MENU_CHOICES)[number];
/** What only the page knows about the document under the menu. */
export interface DocumentMenuContext {
  /** A JSON tree shows: Expand all, Collapse all and Copy JSON path apply. */
  tree: boolean;
  /** A rendered Markdown document shows: Copy as rich text and Export to PDF apply. */
  rich: boolean;
  /** The view takes notes (ADR-041): Add note applies. */
  note?: boolean | undefined;
  /** The link under the click, as the document has it: main offers Copy link if it knows it. */
  link?: string | undefined;
}

export interface OtherWindow {
  window: number;
  profile: string;
  accent: string | null;
  shows: string | null;
}

/** What main holds for a tab a page shows anew (after a crash, or moved in): edit mode, and unsaved text. */
export interface Recovered {
  edit: boolean;
  kept: { text: string; base: string | null } | null;
}

/** The profiles, and which one the window belongs to. */
export interface ProfilesState {
  current: string;
  profiles: ProfileView[];
}

/** Why a profile name was refused, or why the profile's file couldn't be changed (left untouched, SR-17). */
export type ProfileRefusal = 'empty' | 'too-long' | 'control-character' | 'taken' | 'invalid-file';
export type ProfileResult = { ok: true } | { ok: false; reason: ProfileRefusal };

/** A previous session of the profile, as "Restore previous session" lists it. */
export interface PreviousSession {
  snapshot: number;
  savedAt: number;
  windows: number;
  tabs: number;
}

/** The encodings "Reopen with encoding…" offers. */
export const CHOSEN_ENCODINGS = ['utf-8', 'utf-16le', 'utf-16be', 'windows-1252'] as const;
export type ChosenEncoding = (typeof CHOSEN_ENCODINGS)[number];

/** Where a followed link opens: in its own tab, or in a new tab behind it (Ctrl/middle-click). */
export type LinkTarget = 'current' | 'background';

/** Why Chromium's sandbox couldn't start, as detected by the Linux launcher wrapper (ADR-009). */
export type SandboxCause = 'apparmor-userns' | 'suid-helper' | 'unknown';

export type SandboxChoice = 'quit' | 'run-unsandboxed';

export interface AppInfo {
  name: string;
  version: string;
  platform: Platform;
  sandboxed: boolean;
  /** Set while the app shows only the sandbox-unavailable choice (ADR-009). */
  sandboxUnavailable: SandboxCause | null;
  /** This run can install a command-line launcher: the AppImage, or the macOS or Windows app (ADR-008). */
  commandLauncher: boolean;
  /** This window's renderer crashed repeatedly: it shows the crash-loop message, not its tabs (UX §4). */
  crashLoop: boolean;
}

/** What a page knows from its window's creation, before it can ask main anything: all but the crash loop. */
export type StartInfo = Omit<AppInfo, 'crashLoop'>;

/** Renderer → main request/response channels, named `<group>.<method>`. */
export const CHANNELS = [
  'app.info',
  'app.resolveSandboxUnavailable',
  'app.installLauncher',
  'app.installProfileLauncher',
  'app.uninstallProfileLauncher',
  'app.uninstallLauncher',
  'documents.read',
  'documents.setEncoding',
  'documents.followLink',
  'documents.linkTarget',
  'documents.back',
  'documents.forward',
  'documents.resolveImage',
  'documents.toggleTask',
  'documents.missingLinks',
  'documents.pathMenu',
  'documents.contextMenu',
  'documents.save',
  'documents.exportPdf',
  'documents.printPdf',
  'documents.dirty',
  'documents.leaveEdit',
  'documents.paste',
  'documents.closeAnswer',
  'documents.keep',
  'documents.recover',
  'documents.findAll',
  'marks.seen',
  'marks.lastSeen',
  'marks.head',
  'notes.list',
  'notes.save',
  'tabs.snapshot',
  'tabs.activated',
  'tabs.rendering',
  'tabs.rendered',
  'tabs.renderAgain',
  'tabs.position',
  'tabs.zoom',
  'tabs.width',
  'tabs.pin',
  'tabs.notesPanel',
  'tabs.menu',
  'tabs.groupMenu',
  'tabs.groupCreate',
  'tabs.groupLabelMenu',
  'tabs.groupRename',
  'tabs.groupCollapse',
  'tabs.groupByFolder',
  'tabs.viewState',
  'tabs.close',
  'tabs.reopenClosed',
  'tabs.search',
  'tabs.reopenClosedTab',
  'tabs.move',
  'tabs.dragStart',
  'tabs.dragEnd',
  'tabs.adopt',
  'tabs.groupMove',
  'tabs.groupDragStart',
  'tabs.moveTo',
  'tabs.windows',
  'settings.get',
  'session.previous',
  'session.restorePrevious',
  'recent.list',
  'recent.open',
  'recent.clear',
  'drops.open',
  'diagrams.save',
  'diagrams.write',
  'quickOpen.start',
  'quickOpen.query',
  'quickOpen.open',
  'quickOpen.close',
  'quickOpen.browse',
  'watch.choose',
  'watch.stop',
  'watch.open',
  'watch.openAllNew',
  'watch.openAllChanged',
  'watch.state',
  'watch.panel',
  'profiles.created',
  'profiles.undoCreate',
  'profiles.list',
  'profiles.open',
  'profiles.create',
  'profiles.update',
  'profiles.delete',
  'settings.set',
  'settings.reset',
  'settings.fonts',
  'settings.openCustomCss',
  'settings.openNoticeFile',
  'tabs.openSettings',
  'window.command',
  'window.retryAfterCrashes',
  'window.pageFailed',
] as const;

export type Channel = (typeof CHANNELS)[number];

/**
 * Channels only the preload calls, never part of `window.galeo`: what they carry comes from the
 * preload's isolated world, which page script can't reach (SR-12).
 */
export const PRELOAD_CHANNELS = ['drops.register'] as const;
export type PreloadChannel = (typeof PRELOAD_CHANNELS)[number];
/** Every channel main handles. */
export type AnyChannel = Channel | PreloadChannel;

/** Where dropped files go: after a tab (null: before every tab); without `after`, after the shown tab. */
export interface DropTarget {
  after?: string | null;
}

/** Arguments of each channel, as a tuple. */
export interface Requests {
  'app.info': [];
  'app.resolveSandboxUnavailable': [choice: SandboxChoice];
  /** AppImage only: writes `~/.local/bin/galeo` and a desktop entry for this AppImage. */
  'app.installLauncher': [];
  /** AppImage only: removes what install wrote, while it is still galeo's. */
  'app.uninstallLauncher': [];
  /** Adds or removes the sender profile's own launcher, "galeo · <profile>" (#60, Linux). */
  'app.installProfileLauncher': [];
  'app.uninstallProfileLauncher': [];
  /**
   * Reads one of them by id; there is no way to read by path (SR-12). `held`: the version the page shows, so main
   * can send only what was added since (ADR-033); null for none.
   */
  'documents.read': [id: string, held: string | null];
  /** Reads the document with this encoding from now on ("Reopen with encoding…"); null detects it again. */
  'documents.setEncoding': [id: string, encoding: ChosenEncoding | null];
  /** Follows a link of the document, as written in it; main checks it against the file (SR-04). */
  'documents.followLink': [id: string, href: string, target: LinkTarget];
  /** Where a link of the document leads, as the status bar shows it; null when following it would open nothing. Opens nothing. */
  'documents.linkTarget': [id: string, href: string];
  'documents.back': [id: string];
  'documents.forward': [id: string];
  /** An image the document shows, as written in it; main answers with an opaque URL (ADR-004). */
  'documents.resolveImage': [id: string, src: string];
  /** Ticks or unticks the task box on a line while reading, if the file is still `base` (ADR-031). */
  'documents.toggleTask': [id: string, line: number, base: string];
  /** The document's links to local files that don't exist (broken link marks); only links of the text main read. */
  'documents.missingLinks': [id: string];
  /** Asks main for the native menu of the document's path (copy it, reveal it); main acts on the choice. */
  'documents.pathMenu': [id: string];
  /**
   * Asks main for the document's native menu (open with the default app, reveal, copy path). There
   * is no channel that opens a file: only the user's choice in main's menu does (SR-05).
   */
  'documents.contextMenu': [id: string, context: DocumentMenuContext];
  /**
   * Writes the tab's edited text, if main put the tab in edit mode and the file is still the
   * version the page loaded (`base`, from its read or last save). A null `base` writes a file that
   * was gone, only if it's still gone. A reader's input pays for it (ADR-013).
   */
  'documents.save': [id: string, text: string, base: string | null];
  /** Export to PDF (#56): main asks where and answers a one-use token for that file (null: cancelled or no input). */
  'documents.exportPdf': [id: string];
  /** Prints the window, its print copy ready, into the token's file. */
  'documents.printPdf': [token: string];
  /** The reader saw this text of the tab's file: main keeps it as the file's last-seen text (ADR-040). */
  'marks.seen': [id: string, text: string];
  /** The text the reader last saw of the tab's file, kept across restarts, or null (ADR-040). */
  'marks.lastSeen': [id: string];
  /** The tab's file as its last git commit has it (ADR-040). */
  'marks.head': [id: string];
  /** The reader's notes on the tab's file, kept per profile (ADR-041). */
  'notes.list': [id: string];
  /** Keeps these as the notes on the tab's file, replacing what was kept; none deletes them (ADR-041). */
  'notes.save': [id: string, notes: Note[]];
  /** Saving the viewer's diagram (#59): main asks where and answers a one-use token for that file (null: cancelled or no input). */
  'diagrams.save': [format: 'svg' | 'png', name: string];
  /** The diagram for the token's file: its SVG text, or PNG bytes. */
  'diagrams.write': [token: string, data: string | Uint8Array];
  /** Whether the tab in edit mode has unsaved changes (close and quit ask about them). */
  'documents.dirty': [id: string, dirty: boolean];
  /** The page left edit mode (its text is saved or discarded): main takes the grant back. */
  'documents.leaveEdit': [id: string];
  /** Vim's `"+p` (#51): main pastes the system clipboard into the tab in edit mode, as for Ctrl+V; the page never reads it. */
  'documents.paste': [id: string];
  /**
   * The page's answer to `documents.confirmClose`: `asking` at once (it put the question to the
   * reader), then `proceed` (every tab saved or discarded) or `cancel`.
   */
  'documents.closeAnswer': [answer: 'asking' | 'proceed' | 'cancel'];
  /** The tab's unsaved text, which main holds in memory only so a renderer crash doesn't lose it (ADR-013). */
  'documents.keep': [id: string, text: string, base: string | null];
  /** A tab shown anew (after a crash, or moved in): whether it is in edit mode, and its unsaved text. */
  'documents.recover': [id: string];
  /** Searches the source text of the sender's tabs (ADR-024); a newer or empty query stops the last one. */
  'documents.findAll': [query: string, options: { caseSensitive: boolean }];
  /** The sender's tabs, as main knows them. */
  'tabs.snapshot': [];
  /** The window already shows this tab; main records it (the window activates tabs itself, ADR-002). */
  'tabs.activated': [id: string];
  /** How much the tab's rendered content weighs (UTF-16 bytes of its HTML or text), for the warm budget. */
  /** The page is about to insert the tab's document (crash recovery's breadcrumb, ADR-002). */
  'tabs.rendering': [id: string];
  'tabs.rendered': [id: string, weight: number];
  /** The reader asks to render a tab that crashed the window. */
  'tabs.renderAgain': [id: string];
  /** Where the reader is in the tab, reported after scrolling settles. */
  'tabs.position': [id: string, position: ScrollAnchor];
  /** The tab's zoom (1 is 100 %), kept by main for the session. */
  'tabs.zoom': [id: string, zoom: number];
  /** The tab's own reader width, kept by main for the session; null when it follows the setting again. */
  'tabs.width': [id: string, width: ReaderWidth | null];
  /** Pins or unpins the tab (it moves to the end of the pinned block, or just after it). */
  'tabs.pin': [id: string, pinned: boolean];
  /** The window's notes panel opened or closed: its session keeps it (ADR-041). */
  'tabs.notesPanel': [open: boolean];
  /** Shows the tab's right-click menu; main copies or reveals itself, the rest comes back here. */
  'tabs.menu': [id: string];
  /** Shows the tab's group entries alone (Ctrl+Shift+G): main adds and removes itself; a new group comes back (ADR-043). */
  'tabs.groupMenu': [id: string];
  /** Makes a group of these tabs, named as the reader typed (ADR-043). */
  'tabs.groupCreate': [ids: string[], name: string];
  /** Shows a group's menu: main recolours and ungroups itself, the rest comes back here. */
  'tabs.groupLabelMenu': [group: string];
  'tabs.groupRename': [group: string, name: string];
  /** Collapses or expands the group; the page first moves off its shown tab. */
  'tabs.groupCollapse': [group: string, collapsed: boolean];
  /** Groups the window's loose tabs by their repository and first folder (ADR-043). */
  'tabs.groupByFolder': [];
  'tabs.viewState': [id: string, state: TabViewState];
  'tabs.close': [id: string];
  /** Brings back the window's most recently closed tab. */
  'tabs.reopenClosed': [];
  /** Tab search (UX F16): the window's open tabs and its recently closed ones that match `query`. */
  'tabs.search': [query: string];
  /** Brings back one closed tab of the window, by the id tab search gave it (never a window). Spends real input. */
  'tabs.reopenClosedTab': [id: string];
  /**
   * Moves a tab to `position` in the window's order. A drop names the group it lands in, or null for none
   * (ADR-043); without it the tab stays in its group.
   */
  'tabs.move': [id: string, position: number, group?: string | null | undefined];
  /** The reader started dragging the tab: another window may take it, once (ADR-019). Spends real input. */
  'tabs.dragStart': [id: string, token: string];
  /** The window's drag ended without a window taking the tab. */
  'tabs.dragEnd': [id: string, outside: boolean];
  /** The tab another window's drag carries was dropped here, at `position`. */
  'tabs.adopt': [token: string, position: number];
  /** Moves a whole group to `position` in the window's order counted without its tabs (ADR-043). */
  'tabs.groupMove': [group: string, position: number];
  /** The reader started dragging a group's label: another window may take the group, once. Spends real input. */
  'tabs.groupDragStart': [group: string, token: string];
  /** Moves the tab to another window, or to a new one (the palette). Spends real input. */
  'tabs.moveTo': [id: string, target: number | 'new'];
  /** The other windows a tab can move to. Spends real input. */
  'tabs.windows': [];
  'settings.get': [];
  /** The profile's previous sessions ("Restore previous session", UX F6). */
  'session.previous': [];
  /** Opens one of them again, in new windows. */
  'session.restorePrevious': [snapshot: number];
  /** The profile's most recent files, each under an id this window may open (never a path). */
  'recent.list': [];
  'recent.open': [id: string];
  'recent.clear': [];
  /** The paths of a real drop, from the preload only. */
  'drops.register': [paths: string[]];
  'drops.open': [token: string, target: DropTarget];
  'quickOpen.start': [];
  'quickOpen.query': [token: string, query: string];
  'quickOpen.open': [token: string, id: string, newWindow: boolean];
  'quickOpen.close': [token: string];
  /** Asks main's file dialog for files to open in the window (*Open file…*); spends an input credit. */
  'quickOpen.browse': [];
  /** Asks main's folder dialog for a folder to watch (ADR-034); spends an input credit. */
  'watch.choose': [];
  'watch.stop': [];
  /** Opens an entry main offered, by its id; spends an input credit. */
  'watch.open': [id: string, newWindow: boolean];
  /** Opens every entry not opened yet, oldest first; spends an input credit. */
  'watch.openAllNew': [];
  /** Opens the entries changed since the reader read them, each new tab on its first change (ADR-042). */
  'watch.openAllChanged': [];
  'watch.state': [];
  /** The panel opened or closed: the session keeps it. */
  'watch.panel': [open: boolean];
  /** `--profile` created the sender's profile for it: the notice to show, with the token Undo takes (ADR-005). */
  'profiles.created': [];
  /** Undoes a profile `--profile` just created (by the token its notice carried): its files go where they would have without it. */
  'profiles.undoCreate': [token: string];
  'profiles.list': [];
  /** Switches to a profile: its last focused window if it runs, else it starts with its session. */
  'profiles.open': [id: string];
  /** Creates a profile and opens a window of it. */
  'profiles.create': [name: string, accent: string | null];
  /** Renames and recolours the sender's own profile. */
  'profiles.update': [name: string, accent: string | null];
  /** Deletes the sender's own profile: its windows close, its session and settings go (never `default`). */
  'profiles.delete': [];
  'settings.set': [scope: SettingsScope, change: SettingsOverrides];
  /** Drops this profile's own value of a setting ("Reset to global"). */
  'settings.reset': [key: keyof Settings];
  /** The font families installed on the system, for the font pickers (none where they can't be listed). */
  'settings.fonts': [];
  /** Opens the global or this profile's `custom.css` in the user's editor, creating it first. */
  'settings.openCustomCss': [scope: SettingsScope];
  /** Opens the file a settings notice names (by its place in the window's notices, never a path). */
  'settings.openNoticeFile': [index: number];
  /** Shows the window's settings tab (Ctrl+,), opening it if needed. */
  'tabs.openSettings': [];
  /** A window command from the palette, for the sender's window (keys reach main without the page). */
  'window.command': [command: WindowCommand];
  /** The crash-loop message's "Try again": the sender's window reloads with its tabs. Refused otherwise. */
  'window.retryAfterCrashes': [];
  /** The page hit an error it can't go on from (React unmounted it): main recovers the sender's window as after a crash. */
  'window.pageFailed': [];
}

/** Resolved value of each channel. */
export interface Responses {
  'app.info': AppInfo;
  'app.resolveSandboxUnavailable': void;
  /** Where `galeo` was written, or why it wasn't. */
  'app.installLauncher': { ok: true; bin: string } | { ok: false; reason: string };
  /** What was removed, and what was kept because galeo didn't write it. */
  'app.uninstallLauncher': { removed: string[]; kept: string[] };
  'app.installProfileLauncher': { ok: true; path: string } | { ok: false; reason: string };
  'app.uninstallProfileLauncher': { removed: string[]; kept: string[] };
  'documents.read': ReadReply;
  'documents.setEncoding': void;
  'documents.followLink': FollowResult;
  'documents.linkTarget': string | null;
  'documents.back': HistoryResult;
  'documents.forward': HistoryResult;
  'documents.resolveImage': ImageResult;
  'documents.toggleTask': TaskToggleResult;
  'documents.missingLinks': string[];
  'documents.pathMenu': void;
  'documents.contextMenu': DocumentMenuChoice | null;
  'documents.save': SaveResult;
  'documents.exportPdf': string | null;
  'documents.printPdf': 'saved' | 'refused' | 'failed';
  'marks.seen': void;
  'marks.lastSeen': string | null;
  'marks.head': HeadText;
  'notes.list': Note[];
  'notes.save': void;
  'diagrams.save': string | null;
  /** saved; refused (unknown or late token, wrong shape, too big); failed (the write). */
  'diagrams.write': 'saved' | 'refused' | 'failed';
  'documents.dirty': void;
  'documents.leaveEdit': void;
  /** Whether main pasted (the tab is in edit mode, on the reader's input). */
  'documents.paste': boolean;
  'documents.closeAnswer': void;
  'documents.keep': void;
  'documents.recover': Recovered;
  'documents.findAll': FindAllResult;
  'tabs.snapshot': TabSnapshot;
  'tabs.activated': void;
  'tabs.rendering': void;
  'tabs.rendered': void;
  'tabs.renderAgain': void;
  'tabs.position': void;
  'tabs.zoom': void;
  'tabs.width': void;
  'tabs.pin': void;
  'tabs.notesPanel': void;
  'tabs.menu': TabMenuChoice | null;
  'tabs.groupMenu': 'group-new' | null;
  /** The new group's id, or null when main refused (a pinned tab, an empty or overlong name). */
  'tabs.groupCreate': string | null;
  'tabs.groupLabelMenu': GroupMenuChoice | null;
  'tabs.groupRename': void;
  'tabs.groupCollapse': void;
  /** How many tabs it grouped. */
  'tabs.groupByFolder': number;
  'tabs.viewState': void;
  'tabs.close': void;
  /** The reopened tab's id, or null when none was closed. */
  'tabs.reopenClosed': string | null;
  'tabs.search': TabSearchResults;
  /** The reopened tab's id; null when main refused: no such closed tab here, or no real input. */
  'tabs.reopenClosedTab': string | null;
  'tabs.move': void;
  /** False when main refused: a tab the window doesn't have, the settings tab, or no real input. */
  'tabs.dragStart': boolean;
  'tabs.dragEnd': void;
  /** The adopted tab's id; null when no live drag carried that tab from another window. */
  /** The tab now shown: the one handed over, or, for a group, the tab the window shows after it came. */
  'tabs.adopt': string | null;
  'tabs.groupMove': void;
  'tabs.groupDragStart': boolean;
  /** False when main refused: not the window's tab, the settings tab, no real input, or no such window. */
  'tabs.moveTo': boolean;
  'tabs.windows': OtherWindow[];
  'settings.get': SettingsState;
  'session.previous': PreviousSession[];
  'session.restorePrevious': void;
  'recent.list': { id: string; path: string }[];
  'recent.open': void;
  'recent.clear': void;
  'drops.register': void;
  /** A folder was dropped: quick open should open, searching it. */
  'drops.open': { folder: boolean };
  'quickOpen.start': QuickOpenStart;
  'quickOpen.query': QuickOpenResults;
  'quickOpen.open': void;
  'quickOpen.close': void;
  'quickOpen.browse': void;
  'watch.choose': void;
  'watch.stop': void;
  'watch.open': void;
  'watch.openAllNew': void;
  'watch.openAllChanged': void;
  'watch.state': WatchState | null;
  'watch.panel': void;
  'profiles.created': { name: string; token: string } | null;
  'profiles.undoCreate': void;
  'profiles.list': ProfilesState;
  'profiles.open': void;
  'profiles.create': ProfileResult;
  'profiles.update': ProfileResult;
  'profiles.delete': void;
  'settings.set': SettingsResult;
  'settings.reset': SettingsResult;
  'settings.fonts': SystemFont[];
  'settings.openCustomCss': void;
  'settings.openNoticeFile': void;
  'tabs.openSettings': string;
  'window.command': void;
  'window.retryAfterCrashes': void;
  'window.pageFailed': void;
}

/** Main → renderer events, named `<group>.<event>`; the page subscribes with `<group>.on<Event>`. */
export const EVENTS = ['tabs.changed', 'tabs.goTo', 'tabs.demote', 'tabs.stale', 'tabs.dragging', 'documents.editMode', 'documents.spellingMenu', 'documents.confirmClose', 'settings.changed', 'profiles.changed', 'quickOpen.results', 'drops.received', 'watch.changed'] as const;

export type EventName = (typeof EVENTS)[number];

/** The payload of each event. */
export interface Events {
  /** The window's tabs changed; a snapshot with a higher revision replaces the one before. */
  'tabs.changed': TabSnapshot;
  /** Show the tab at a line or heading: a file opened as `path:42` or `path#heading` (#88). */
  'tabs.goTo': { id: string; place: Place };
  /** Hibernate these tabs: drop their rendered content, keep their place (ADR-002). */
  'tabs.demote': string[];
  /** The tab's file changed since the read it shows; read it again. */
  'tabs.stale': string;
  /** A tab is being dragged, in any window: the whole tab bar takes drops until it ends (ADR-019). */
  'tabs.dragging': boolean;
  /**
   * Ctrl+E (seen by main, never sent by the page): `granted`, the tab is now in edit mode; `leave`,
   * the reader asks to leave it, which the page does once its text is saved or discarded (ADR-013).
   */
  'documents.editMode': { id: string; edit: 'granted' | 'leave' | 'refused'; replace?: true };
  /** A right-click in the tab's spell-checked editor (#52): ask for the document menu, which main tops with the spelling. */
  'documents.spellingMenu': { id: string };
  /** The window is closing (or the app quitting, or its profile going) with these tabs unsaved: ask the reader. */
  'documents.confirmClose': string[];
  'settings.changed': SettingsState;
  /** A profile was created, renamed, recoloured, deleted, started or stopped. */
  'profiles.changed': ProfilesState;
  /** More results for the open quick open's query: its repository walk found more. */
  'quickOpen.results': QuickOpenResults;
  /** Files were dropped on the window: open them where the drop landed with this token. */
  'drops.received': { token: string; count: number };
  /** The window's watched folder panel changed; null: the window stopped watching. */
  'watch.changed': WatchState | null;
}

type Group<C extends string> = C extends `${infer G}.${string}` ? G : never;

/** The API the preload exposes as `window.galeo`. */
export type GaleoApi = {
  [G in Group<Channel | EventName>]: {
    [C in Channel as C extends `${G}.${infer M}` ? M : never]: (
      ...args: Requests[C]
    ) => Promise<Responses[C]>;
  } & {
    [E in EventName as E extends `${G}.${infer N}` ? `on${Capitalize<N>}` : never]: (
      listener: (payload: Events[E]) => void,
    ) => () => void;
  };
} & { app: { readonly startInfo: StartInfo | null } };
