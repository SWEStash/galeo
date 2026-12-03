// What the rendered diff view shows for each source line (ADR-039): the reader's index of a patch
// (shared/diff-index) turned into rows: numbers, a mark, text, and a header for each file and commit.
import { ADDED, COMMIT, CONTEXT, REMOVED, type DiffCommit, type DiffFile, type DiffIndex } from '../../shared/diff-index';
import type { OutlineEntry } from '../worker/pipeline/render';

/** A row shows at most this much of its line: laying out a megabyte in one row would stall the page. */
const MAX_ROW_CHARS = 2000;

type DiffRowKind = 'other' | 'context' | 'added' | 'removed' | 'note' | 'hunk' | 'meta' | 'file' | 'commit' | 'message';

interface DiffRow {
  kind: DiffRowKind;
  /** Line numbers as shown, '' where the line has none. */
  oldNumber: string;
  newNumber: string;
  /** '+' or '−' beside a changed line. */
  mark: '' | '+' | '−';
  text: string;
}

export interface DiffModel {
  readonly lines: number;
  /** The row for 0-based `line`. */
  row(line: number): DiffRow;
  /** Line `line` of the source as written (clipped as rows are). */
  source(line: number): string;
  /** Where a row's text starts in its source line: 1 past a changed or context line's prefix; null for a header row, which shows other text. */
  textOffset(line: number): number | null;
  /** The file `line` belongs to, or null (text before or between files, a commit's header). */
  fileAt(line: number): DiffFile | null;
  /** A file's header: its path (`old → new` for a rename), a word for its status, `+N −M`. */
  fileTitle(file: DiffFile): { path: string; status: string; counts: string };
  readonly files: readonly DiffFile[];
  readonly commits: readonly DiffCommit[];
  /** The longest line, in characters (clipped as rows are). */
  readonly widest: number;
}

const STATUS_WORDS: Record<DiffFile['status'], string> = { modified: '', added: 'new', deleted: 'deleted', renamed: 'renamed', copied: 'copied', binary: 'binary' };

const KINDS: readonly DiffRowKind[] = ['other', 'context', 'added', 'removed', 'note', 'hunk', 'meta', 'meta', 'note', 'meta', 'message'];

/** The last entry whose first line is at or before `line`, by binary search; -1 if none. */
function lastAtOrBefore(entries: readonly { first: number }[], line: number): number {
  let low = 0;
  let high = entries.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    if (entries[middle]!.first <= line) {
      found = middle;
      low = middle + 1;
    } else high = middle - 1;
  }
  return found;
}

const outlines = new WeakMap<DiffModel, OutlineEntry[]>();

/** The outline of a patch (ADR-039): its commits, and each one's files under it; ids name the line. */
export function diffOutline(model: DiffModel): OutlineEntry[] {
  const known = outlines.get(model);
  if (known) return known;
  const entries: OutlineEntry[] = [];
  let commit = 0;
  const depth = model.commits.length > 0 ? 2 : 1;
  for (const file of model.files) {
    while (commit < model.commits.length && model.commits[commit]!.first < file.first) {
      const { first, subject } = model.commits[commit++]!;
      entries.push({ depth: 1, text: subject || 'Commit', id: `diff-line-${first + 1}`, line: first + 1 });
    }
    const { path, status } = model.fileTitle(file);
    entries.push({ depth, text: status ? `${path} (${status})` : path, id: `diff-line-${file.first + 1}`, line: file.first + 1 });
  }
  for (const { first, subject } of model.commits.slice(commit)) entries.push({ depth: 1, text: subject || 'Commit', id: `diff-line-${first + 1}`, line: first + 1 });
  outlines.set(model, entries);
  return entries;
}

export function createDiffModel(text: string, index: DiffIndex): DiffModel {
  const { kinds, oldNumbers, newNumbers, starts, files, commits } = index;
  const lineText = (line: number) => {
    let end = starts[line + 1]!;
    if (end > starts[line]! && text.charCodeAt(end - 1) === 0x0a) end--;
    if (end > starts[line]! && text.charCodeAt(end - 1) === 0x0d) end--;
    return text.slice(starts[line]!, Math.min(end, starts[line]! + MAX_ROW_CHARS));
  };
  let widest = 0;
  // Each line's start to the next one's, less its line end (a CR as well is close enough).
  for (let line = 0; line < index.lines; line++) widest = Math.max(widest, starts[line + 1]! - starts[line]! - 1);

  const fileAt = (line: number): DiffFile | null => {
    const at = lastAtOrBefore(files, line);
    const file = at < 0 ? null : files[at]!;
    return file && line <= file.last ? file : null;
  };
  const commitStartingAt = (line: number): DiffCommit | null => {
    const at = lastAtOrBefore(commits, line);
    return at >= 0 && commits[at]!.first === line ? commits[at]! : null;
  };
  const fileTitle = (file: DiffFile) => {
    const path = file.status === 'renamed' || file.status === 'copied' ? `${file.oldPath ?? '?'} → ${file.newPath ?? '?'}` : (file.newPath ?? file.oldPath ?? 'unnamed file');
    const status = [STATUS_WORDS[file.status], file.mismatch ? "counts don't match" : ''].filter(Boolean).join(', ');
    return { path, status, counts: file.status === 'binary' ? '' : `+${file.added} −${file.removed}` };
  };

  return {
    lines: index.lines,
    files,
    commits,
    widest: Math.min(widest, MAX_ROW_CHARS),
    fileAt,
    fileTitle,
    source: lineText,
    textOffset(line) {
      const kind = kinds[line]!;
      if (fileAt(line)?.first === line || (kind === COMMIT && commitStartingAt(line))) return null;
      return kind === CONTEXT || kind === ADDED || kind === REMOVED ? 1 : 0;
    },
    row(line) {
      const kind = kinds[line]!;
      const number = (value: number) => (value === 0 ? '' : String(value));
      const raw = lineText(line);
      const file = fileAt(line);
      if (file && file.first === line) {
        const title = fileTitle(file);
        return { kind: 'file', oldNumber: '', newNumber: '', mark: '', text: [title.path, title.status, title.counts].filter(Boolean).join('   ') };
      }
      const commit = kind === COMMIT ? commitStartingAt(line) : null;
      if (commit) return { kind: 'commit', oldNumber: '', newNumber: '', mark: '', text: [commit.subject || raw, [commit.author, commit.date].filter(Boolean).join(', ')].filter(Boolean).join('   ') };
      const changed = kind === CONTEXT || kind === ADDED || kind === REMOVED;
      return {
        kind: KINDS[kind] ?? 'other',
        oldNumber: number(oldNumbers[line]!),
        newNumber: number(newNumbers[line]!),
        mark: kind === ADDED ? '+' : kind === REMOVED ? '−' : '',
        // The prefix becomes the mark and the gutter.
        text: changed ? raw.slice(1) : raw,
      };
    },
  };
}
