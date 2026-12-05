/** A note on what the reader read (ADR-041): on a block or a selection, kept per profile and file. */
export interface Note {
  id: string;
  /** The first and last source lines (1-based) of the text it is about, where it last was. */
  line: number;
  end: number;
  /** The text it is about: a block's text or the selection. */
  quote: string;
  /** The reader's words. */
  text: string;
  /** When it was made (ms since the epoch). */
  at: number;
}

/** ADR-041's caps: notes a document, characters of a quote and of a note. */
export const NOTES_MAX = 200;
export const NOTE_QUOTE_MAX = 2_000;
export const NOTE_TEXT_MAX = 10_000;
/** The error main answers when a document's notes would be over 1 MB on disk (SR-18). */
export const NOTES_TOO_LARGE = 'notes too large';
