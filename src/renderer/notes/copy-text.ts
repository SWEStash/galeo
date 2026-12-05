import type { PlacedNote } from './place';

/** `text` as inline code, fenced with more backticks than it holds. */
function code(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  return longest ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
}

/**
 * What *Copy notes* puts on the clipboard (ADR-041 pt 7): the file's path, then the notes in document
 * order as a numbered list, each with its line, its quote as a quote, and the reader's words.
 */
export function notesMarkdown(path: string, notes: readonly PlacedNote[]): string {
  const ordered = [...notes].sort((a, b) => a.line - b.line || a.at - b.at);
  const items = ordered.map((note, i) => {
    const number = `${i + 1}. `;
    const pad = ' '.repeat(number.length);
    const where = note.end > note.line ? `Lines ${note.line}–${note.end}` : `Line ${note.line}`;
    const quote = note.quote.split('\n').map((line) => `${pad}> ${line}`.trimEnd());
    const words = note.text.split('\n').map((line) => (line ? pad + line : ''));
    return [`${number}${where}${note.gone ? ' (text no longer in the file)' : ''}:`, ...quote, '', ...words, ''].join('\n');
  });
  return [`Notes on ${code(path)}`, '', ...items].join('\n');
}
