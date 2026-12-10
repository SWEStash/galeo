import { z, type ZodType } from 'zod';
import type { RecentFile } from '../../core/session/recent';
import type { SessionFile } from '../../core/session/model';
import { HISTORY_DEPTH } from '../../core/tabs/registry';
import { isProfileId } from '../../core/profiles/names';
import type { Parse } from '../../core/settings/json-file';
import { CHOSEN_ENCODINGS } from '../../shared/contracts';
import { ANCHOR_MAX, GROUP_NAME_MAX } from '../../shared/tabs';
import { readerWidth, scrollAnchor, tabViewState, zoomLevel } from '../../shared/contracts/schemas';
import { parserFor } from '../schemas/parse';

/**
 * Schemas for the app-written state files (SR-16, SR-17): paths, positions and view state only,
 * bounded so a hostile or corrupt file can't make restoring expensive.
 */
// Absolute: POSIX, a drive letter, or a UNC share. Windows long paths reach 32,767 characters.
const path = z
  .string()
  .min(1)
  .max(32_767)
  .refine((value) => value.startsWith('/') || /^[A-Za-z]:[\\/]/.test(value) || value.startsWith('\\\\'), 'absolute path');

const entry = z.strictObject({
  path,
  // As long as a link may be (`documents.followLink` takes 8,192).
  anchor: z.string().max(ANCHOR_MAX).nullable(),
  position: scrollAnchor.optional(),
  encoding: z.enum(CHOSEN_ENCODINGS).optional(),
  ...tabViewState.shape,
  chosen: z.literal(true).optional(),
});

const tab = z
  .strictObject({
    entries: z.array(entry).min(1).max(HISTORY_DEPTH),
    index: z.int().min(0),
    zoom: zoomLevel.optional(),
    width: readerWidth.optional(),
    pinned: z.literal(true).optional(),
    // An index into the window's groups (ADR-043); one naming no group is ignored on restore.
    group: z.int().min(0).max(999).optional(),
  })
  .refine((value) => value.index < value.entries.length, 'index outside the history');

// A colour that isn't an accent's name is read as the first accent on restore.
const group = z.strictObject({ name: z.string().min(1).max(GROUP_NAME_MAX), color: z.string().max(40), collapsed: z.literal(true).optional() });

const window = z
  .strictObject({
    bounds: z
      .strictObject({
        x: z.int().min(-100_000).max(100_000),
        y: z.int().min(-100_000).max(100_000),
        width: z.int().min(100).max(100_000),
        height: z.int().min(100).max(100_000),
        maximized: z.boolean(),
      })
      .nullable(),
    active: z.int().min(0).nullable(),
    tabs: z.array(tab).max(1000),
    // Whether it still is a folder is checked when the window is restored (ADR-034).
    watch: z.strictObject({ folder: path, panel: z.boolean() }).optional(),
    notesPanel: z.literal(true).optional(),
    groups: z.array(group).max(1000).optional(),
  })
  .refine((value) => value.active === null || value.active < value.tabs.length, 'active tab outside the tabs');

const session = z
  .strictObject({
    savedAt: z.number().min(0),
    windows: z.array(window).max(50),
    focusOrder: z.array(z.int().min(0)).max(50),
  })
  .refine((value) => value.focusOrder.every((index) => index < value.windows.length), 'focus order names a missing window');

const recent = z.strictObject({
  files: z.array(z.strictObject({ path, openedAt: z.number().min(0) })).max(200),
});

export const parseSession: Parse<SessionFile> = parserFor(session as ZodType<SessionFile>);
export const parseRecentFiles: Parse<{ files: RecentFile[] }> = parserFor(recent as ZodType<{ files: RecentFile[] }>);

const appState = z.strictObject({
  lastProfile: z.string().refine(isProfileId, 'profile id').nullable(),
});

export const parseAppState: Parse<{ lastProfile: string | null }> = parserFor(appState);
