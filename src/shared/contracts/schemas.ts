import { z, type ZodType } from 'zod';
import { WINDOW_COMMANDS } from '../keymap';
import { TAB_PANEL_MAX, TAB_PANEL_MIN, type SettingsOverrides } from '../settings';
import { CHOSEN_ENCODINGS, type AnyChannel, type Requests } from './ipc';
import { LINK_MAX, READ_MAX_BYTES } from '../documents';
import { SPLIT_MAX_RATIO, SPLIT_MIN_RATIO } from '../formats';
import { PLACE_LINE_MAX } from '../tabs';
import { NOTE_QUOTE_MAX, NOTE_TEXT_MAX, NOTES_MAX, type Note } from '../notes';

/**
 * Argument schemas for every renderer → main channel. Imported by main only (SR-11), and kept out
 * of `index.ts` so the preload and renderer never reach zod.
 */
const documentId = z.string().min(1).max(64);
/** A tab drag's single-use token, made by the page that starts the drag (ADR-022). */
const dragToken = z.uuid();
/** A document version: the content hash a read gave (ADR-013). */
const version = z.string().min(1).max(128);

/** Where a tab is scrolled (ADR-002); also stored in sessions. */
export const scrollAnchor = z.strictObject({
  line: z.int().min(1).max(PLACE_LINE_MAX),
  offset: z.number().min(-1e7).max(1e7),
  heading: z.string().min(1).max(256).nullable(),
  fraction: z.number().min(0).max(1),
});

const profileId = z.string().min(1).max(32);
const profileName = z.string().max(256);
// Any colour `profile.json` may hold: the dialogs offer presets, and a hand-picked one survives a rename.
const accent = z.string().regex(/^#[0-9a-f]{6}$/i).nullable();

/** A table's separator as the reader sets it (ADR-021). */
const separatorChoice = z.enum(['auto', ',', ';', '\t', '|']);

/** A reading column's width: 40 to 200 ch, or the whole window (the `measure` setting and a tab's own). */
export const readerWidth = z.union([z.int().min(40).max(200), z.literal('full')]);

/** Every setting a file or the Settings tab may set (SR-17), each optional. */
export const settingsOverrides = z.strictObject({
  themeMode: z.enum(['system', 'light', 'dark']),
  proseFont: z.string().min(1).max(100),
  codeFont: z.string().min(1).max(100),
  fontSize: z.int().min(10).max(40),
  measure: readerWidth,
  statusBar: z.boolean(),
  quickOpenExclude: z.array(z.string().min(1).max(255)).max(1000),
  warmTabs: z.int().min(0).max(20),
  warmMegabytes: z.int().min(1).max(1024),
  tableSeparator: separatorChoice,
  tableHeader: z.boolean(),
  tabsPosition: z.enum(['top', 'left']),
  tabPanelWidth: z.int().min(TAB_PANEL_MIN).max(TAB_PANEL_MAX),
  vimKeys: z.boolean(),
  spellCheck: z.boolean(),
}).partial();

/** A tab's zoom, 50 % to 300 %. */
export const zoomLevel = z.number().min(0.5).max(3);
const quickOpenToken = z.string().min(1).max(64);
/** A tab's chosen view and follow state; only what differs from the defaults is ever set. */
export const tabViewState = z.strictObject({
  view: z.enum(['rendered', 'source', 'split']).exactOptional(),
  follow: z.literal(true).exactOptional(),
  ratio: z.number().min(SPLIT_MIN_RATIO).max(SPLIT_MAX_RATIO).exactOptional(),
  compare: z.literal('head').exactOptional(),
  table: z
    .strictObject({
      separator: separatorChoice.exactOptional(),
      header: z.boolean().exactOptional(),
      asTable: z.literal(true).exactOptional(),
    })
    .exactOptional(),
});

/** A document's notes, within ADR-041's caps: checked as the page sends them and as main reads them back. */
export const noteList: ZodType<Note[]> = z
  .array(
    z.strictObject({
      id: z.string().min(1).max(64),
      line: z.int().min(1),
      end: z.int().min(1),
      quote: z.string().max(NOTE_QUOTE_MAX),
      text: z.string().max(NOTE_TEXT_MAX),
      at: z.number().nonnegative(),
    }),
  )
  .max(NOTES_MAX);

export const requestSchemas: { [C in AnyChannel]: ZodType<Requests[C]> } = {
  'app.info': z.tuple([]),
  'app.resolveSandboxUnavailable': z.tuple([z.enum(['quit', 'run-unsandboxed'])]),
  'app.installLauncher': z.tuple([]),
  'app.uninstallLauncher': z.tuple([]),
  'app.installProfileLauncher': z.tuple([]),
  'app.uninstallProfileLauncher': z.tuple([]),
  'documents.read': z.tuple([documentId, version.nullable()]),
  'documents.setEncoding': z.tuple([documentId, z.enum(CHOSEN_ENCODINGS).nullable()]),
  'documents.followLink': z.tuple([documentId, z.string().min(1).max(LINK_MAX), z.enum(['current', 'background'])]),
  'documents.linkTarget': z.tuple([documentId, z.string().min(1).max(LINK_MAX)]),
  'documents.back': z.tuple([documentId]),
  'documents.forward': z.tuple([documentId]),
  'documents.resolveImage': z.tuple([documentId, z.string().min(1).max(8192)]),
  'documents.missingLinks': z.tuple([documentId]),
  'documents.toggleTask': z.tuple([documentId, z.number().int().min(1).max(100_000_000), z.string().min(1).max(256)]),
  'documents.pathMenu': z.tuple([documentId]),
  'documents.contextMenu': z.tuple([documentId, z.strictObject({ tree: z.boolean(), rich: z.boolean(), note: z.boolean().optional(), link: z.string().min(1).max(LINK_MAX).optional() })]),
  'documents.save': z.tuple([documentId, z.string().max(READ_MAX_BYTES), version.nullable()]),
  'documents.exportPdf': z.tuple([documentId]),
  'documents.printPdf': z.tuple([z.string().min(1).max(100)]),
  // A document's text, at most ADR-030's 2 M characters: a longer one gets no marks, and nothing kept (SR-18).
  'marks.seen': z.tuple([documentId, z.string().max(2_000_000)]),
  'marks.lastSeen': z.tuple([documentId]),
  'marks.head': z.tuple([documentId]),
  'notes.list': z.tuple([documentId]),
  'notes.save': z.tuple([documentId, noteList]),
  'diagrams.save': z.tuple([z.enum(['svg', 'png']), z.string().max(200)]),
  // An SVG's text, or a PNG's bytes, at most 20 MiB (DIAGRAM_MAX_BYTES; main checks them against the format).
  'diagrams.write': z.tuple([
    z.string().min(1).max(100),
    z.union([z.string().min(1).max(20 * 1024 * 1024), z.instanceof(Uint8Array).refine((bytes) => bytes.byteLength > 0 && bytes.byteLength <= 20 * 1024 * 1024, 'size')]),
  ]),
  'documents.dirty': z.tuple([documentId, z.boolean()]),
  'documents.leaveEdit': z.tuple([documentId]),
  'documents.paste': z.tuple([documentId]),
  'documents.closeAnswer': z.tuple([z.enum(['asking', 'proceed', 'cancel'])]),
  'documents.keep': z.tuple([documentId, z.string().max(READ_MAX_BYTES), version.nullable()]),
  'documents.recover': z.tuple([documentId]),
  'documents.findAll': z.tuple([z.string().max(1024), z.strictObject({ caseSensitive: z.boolean() })]),
  'tabs.snapshot': z.tuple([]),
  'tabs.activated': z.tuple([documentId]),
  'tabs.rendering': z.tuple([documentId]),
  'tabs.rendered': z.tuple([documentId, z.int().min(0).max(2 ** 31)]),
  'tabs.renderAgain': z.tuple([documentId]),
  'tabs.position': z.tuple([documentId, scrollAnchor]),
  'tabs.zoom': z.tuple([documentId, zoomLevel]),
  'tabs.width': z.tuple([documentId, readerWidth.nullable()]),
  'tabs.pin': z.tuple([documentId, z.boolean()]),
  'tabs.notesPanel': z.tuple([z.boolean()]),
  'tabs.menu': z.tuple([documentId]),
  'tabs.groupMenu': z.tuple([documentId]),
  'tabs.groupCreate': z.tuple([z.array(documentId).min(1).max(1000), z.string().max(1000)]),
  'tabs.groupLabelMenu': z.tuple([documentId]),
  'tabs.groupRename': z.tuple([documentId, z.string().max(1000)]),
  'tabs.groupCollapse': z.tuple([documentId, z.boolean()]),
  'tabs.groupByFolder': z.tuple([]),
  'tabs.viewState': z.tuple([documentId, tabViewState]),
  'tabs.close': z.tuple([documentId]),
  'tabs.reopenClosed': z.tuple([]),
  'tabs.search': z.tuple([z.string().max(1024)]),
  'tabs.reopenClosedTab': z.tuple([documentId]),
  'tabs.move': z.tuple([documentId, z.int().min(0).max(9999), z.union([documentId, z.null()]).optional()]),
  'tabs.dragStart': z.tuple([documentId, dragToken]),
  'tabs.dragEnd': z.tuple([documentId, z.boolean()]),
  'tabs.adopt': z.tuple([dragToken, z.int().min(0).max(9999)]),
  'tabs.groupMove': z.tuple([documentId, z.int().min(0).max(9999)]),
  'tabs.groupDragStart': z.tuple([documentId, dragToken]),
  'tabs.moveTo': z.tuple([documentId, z.union([z.int().min(1).max(2 ** 31), z.literal('new')])]),
  'tabs.windows': z.tuple([]),
  'settings.get': z.tuple([]),
  'session.previous': z.tuple([]),
  'session.restorePrevious': z.tuple([z.int().min(1).max(3)]),
  'recent.list': z.tuple([]),
  'recent.open': z.tuple([documentId]),
  'recent.clear': z.tuple([]),
  'drops.register': z.tuple([z.array(z.string().min(1).max(32_767)).min(1).max(1000)]),
  'drops.open': z.tuple([z.string().min(1).max(64), z.strictObject({ after: documentId.nullable().exactOptional() })]),
  'quickOpen.start': z.tuple([]),
  'quickOpen.query': z.tuple([quickOpenToken, z.string().max(4096)]),
  'quickOpen.open': z.tuple([quickOpenToken, documentId, z.boolean()]),
  'quickOpen.close': z.tuple([quickOpenToken]),
  'quickOpen.browse': z.tuple([]),
  'watch.choose': z.tuple([]),
  'watch.stop': z.tuple([]),
  'watch.open': z.tuple([documentId, z.boolean()]),
  'watch.openAllNew': z.tuple([]),
  'watch.openAllChanged': z.tuple([]),
  'watch.state': z.tuple([]),
  'watch.panel': z.tuple([z.boolean()]),
  'profiles.created': z.tuple([]),
  'profiles.undoCreate': z.tuple([documentId]),
  'profiles.list': z.tuple([]),
  'profiles.open': z.tuple([profileId]),
  // Names are checked by main's own rules; this only bounds them.
  'profiles.create': z.tuple([profileName, accent]),
  'profiles.update': z.tuple([profileName, accent]),
  'profiles.delete': z.tuple([]),
  'settings.set': z.tuple([z.enum(['global', 'profile']), settingsOverrides as ZodType<SettingsOverrides>]),
  'settings.reset': z.tuple([z.enum(Object.keys(settingsOverrides.shape) as [keyof typeof settingsOverrides.shape, ...(keyof typeof settingsOverrides.shape)[]])]),
  'settings.fonts': z.tuple([]),
  'settings.openCustomCss': z.tuple([z.enum(['global', 'profile'])]),
  'settings.openNoticeFile': z.tuple([z.int().min(0).max(100)]),
  'tabs.openSettings': z.tuple([]),
  'window.command': z.tuple([z.enum(WINDOW_COMMANDS)]),
  'window.retryAfterCrashes': z.tuple([]),
  'window.pageFailed': z.tuple([]),
};
