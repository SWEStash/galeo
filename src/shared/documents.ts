import type { FormatId, ViewMode } from './formats';
import type { ScrollAnchor } from './tabs';

/** The longest link href the page may send to main. */
export const LINK_MAX = 8192;

/** Larger files aren't read at all (the too-large state); logs of 100 MB+ still open. A save's text has the same cap. */
export const READ_MAX_BYTES = 256 * 1024 * 1024;

export type TextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'utf-32le' | 'utf-32be' | 'windows-1252';

/** A document open in a window. The renderer names it by `id` only (SR-12). */
export interface DocumentRecord {
  id: string;
  /** Empty for the settings tab. */
  path: string;
  /** Set on the window's settings tab (UX: a special tab); every other tab shows a file. */
  kind?: 'settings';
}

/** A document's text and how to show it, or the state to show instead (UX §4). */
export type DocumentContent =
  | {
      state: 'ready';
      path: string;
      format: FormatId;
      view: ViewMode;
      banner: 'too-large' | null;
      text: string;
      encoding: TextEncoding;
      /** Not valid UTF-8 and no byte order mark: the encoding banner names the guess. */
      guessedEncoding: boolean;
      size: number;
      /** The content hash of the bytes read: a save names it, and main refuses if the file moved on (ADR-013). */
      version: string;
      /** Set by the page only: the text is the one it showed, up to here, plus what main sent as added (ADR-033). */
      grownFrom?: number;
    }
  | { state: 'empty'; path: string; format: FormatId }
  | { state: 'binary'; path: string; size: number }
  | { state: 'too-large'; path: string; maxBytes: number }
  | { state: 'missing' | 'no-permission' | 'not-a-file' | 'unreadable'; path: string };

/**
 * A re-read's reply when the page holds version `base` and the file only grew (ADR-033): the new text, to join
 * to the page's own, with the whole file's size and version. The page turns it into a full `DocumentContent`.
 */
interface AppendedContent {
  state: 'appended';
  path: string;
  base: string;
  text: string;
  size: number;
  version: string;
}

/** What `documents.read` replies: the document, or what was added to the version the page holds. */
export type ReadReply = DocumentContent | AppendedContent;

/**
 * What a save did (ADR-013). `conflict`: the file is no longer the version the page loaded (null:
 * it's gone), and nothing was written. `refused`: the tab isn't in edit mode, or no input of the
 * reader's asked for it.
 */
/** Main's refusal of a request about a tab it no longer has (closed, or moved to another window). */
export const UNKNOWN_DOCUMENT = 'unknown document';

export type SaveResult =
  | { kind: 'saved'; version: string }
  | { kind: 'conflict'; version: string | null }
  | { kind: 'unencodable'; character: string; line: number }
  | { kind: 'failed'; reason: 'no-permission' | 'not-a-file' | 'unavailable' | 'too-large' }
  | { kind: 'refused'; reason: 'not-editable' | 'no-input' };

/** What ticking a task box while reading did (ADR-031): saved, or why not. */
/** Why a file has no last-commit version to compare with (ADR-040); the status bar says it, never an error. */
export type HeadReason = 'no-git' | 'not-repo' | 'not-committed' | 'too-large' | 'failed';
/** A file as its last commit has it, decoded as the tab reads it, or why there is none (ADR-040). */
export type HeadText = { kind: 'text'; text: string } | { kind: 'none'; reason: HeadReason };

export type TaskToggleResult =
  | { kind: 'saved'; version: string }
  | { kind: 'conflict'; version: string | null }
  | { kind: 'unencodable'; character: string; line: number }
  | { kind: 'failed'; reason: 'no-permission' | 'not-a-file' | 'unavailable' | 'too-large' }
  | { kind: 'refused'; reason: 'no-input' | 'editing' | 'not-a-task' | 'not-in-place' | 'unavailable' };

/** Why a link wasn't followed; the page shows it in the status bar. */
export type RefusalReason =
  | 'not-in-document'
  | 'no-input'
  | 'scheme'
  | 'host'
  | 'malformed'
  | 'rate-limited'
  | 'blocked'
  | 'unavailable'
  | 'open-failed';

/**
 * What following a link did. After `navigated`, the page reads the document again; `opened` put it
 * in a new tab behind this one.
 */
export type FollowResult =
  | { kind: 'navigated'; anchor: string | null }
  | { kind: 'opened' }
  | { kind: 'anchor'; anchor: string }
  | { kind: 'external' }
  | { kind: 'refused'; reason: RefusalReason };

/** What a step back or forward in a tab's history did; `position` is where the reader last was there. */
export type HistoryResult =
  | { kind: 'navigated'; anchor: string | null; position: ScrollAnchor | null }
  | { kind: 'anchor'; anchor: string; position: ScrollAnchor | null }
  | { kind: 'none' };

/** A local image the page may show: an opaque `galeo://file/…` URL, or why not. */
export type ImageResult =
  /** `size`: what an SVG with only a viewBox measures, which the browser engine can't tell (#44). */
  | { kind: 'image'; url: string; size?: { width: number; height: number } }
  | { kind: 'refused'; reason: 'not-in-document' | 'missing' | 'not-an-image' | 'too-large' | 'unavailable' };
