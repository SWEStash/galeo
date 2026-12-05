import type { Note } from '../../shared/notes';

/** A note as the document now stands: where its text is, or gone from the file (ADR-041). */
export interface PlacedNote extends Note {
  gone: boolean;
}

/**
 * Letters and digits only, lower case: a quote taken from the rendered view ("Step 2") then matches its
 * Markdown ("Step **2**"), and changes in spacing or wrapping don't lose a note.
 */
const key = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** The same of the file's text, less what never shows: link targets and HTML tags. */
const sourceKey = (text: string) => key(text.replace(/\]\([^)]*\)/g, ']').replace(/<[^>]*>/g, ''));

/**
 * Places each note again in a new text of its file (ADR-041 pt 4): kept where its quote still sits at its
 * lines, else moved to the copy nearest to where it was, else gone (its last place kept).
 */
export function placeNotes(notes: readonly Note[], text: string): PlacedNote[] {
  const lines = text.split('\n');
  let index: { joined: string; lineAt: Int32Array } | null = null;
  // Built on the first note that moved: each character of the keyed text names its line.
  const build = () => {
    const keyed = lines.map(sourceKey);
    const joined = keyed.join('');
    const lineAt = new Int32Array(joined.length);
    let at = 0;
    keyed.forEach((part, line) => {
      lineAt.fill(line, at, at + part.length);
      at += part.length;
    });
    return { joined, lineAt };
  };
  return notes.map((note) => {
    const wanted = key(note.quote);
    const fits = note.end <= lines.length;
    if (fits && sourceKey(lines.slice(note.line - 1, note.end).join('\n')).includes(wanted)) return { ...note, gone: false };
    if (!wanted) return { ...note, gone: true };
    index ??= build();
    let best: { line: number; end: number } | null = null;
    for (let at = index.joined.indexOf(wanted); at !== -1; at = index.joined.indexOf(wanted, at + 1)) {
      const line = index.lineAt[at]! + 1;
      if (best && Math.abs(line - note.line) >= Math.abs(best.line - note.line)) continue;
      best = { line, end: index.lineAt[at + wanted.length - 1]! + 1 };
    }
    return best ? { ...note, ...best, gone: false } : { ...note, gone: true };
  });
}
