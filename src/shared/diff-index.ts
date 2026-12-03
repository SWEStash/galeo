// The diff reader behind the rendered diff view (ADR-039). One pass over the lines, in order: each
// source line gets a kind and its old and new line numbers, in typed arrays, and the files and commits
// it finds are listed with where they start. Linear in the input; the one regular expression (a
// hunk's `@@` header) has no nested or overlapping quantifiers. Text it doesn't recognise is `OTHER`,
// shown as it is: the view never refuses a patch.

/** What a source line is, by index into `DIFF_LINE_KINDS`. */
export const OTHER = 0;
export const CONTEXT = 1;
export const ADDED = 2;
export const REMOVED = 3;
/** "\ No newline at end of file": belongs to the line before it, counts on neither side. */
export const NO_NEWLINE = 4;
export const HUNK = 5;
/** `diff --git`, `---`/`+++`, `Index:`: the lines that name a file. */
export const FILE = 6;
/** git's extended headers: `index`, modes, similarity, rename and copy lines. */
export const META = 7;
/** "Binary files … differ", and a `GIT binary patch` with its data. */
export const BINARY = 8;
/** A commit's header: `From <hash>` and the mail headers, or `commit`, `Author:`, `Date:`. */
export const COMMIT = 9;
/** A commit's message, its `---` and diffstat. */
export const MESSAGE = 10;

export const DIFF_LINE_KINDS = ['other', 'context', 'added', 'removed', 'no-newline', 'hunk', 'file', 'meta', 'binary', 'commit', 'message'] as const;

/** A patch longer than this opens as source (ADR-039 "Limits"). */
const DIFF_MAX_LINES = 500_000;

type DiffFileStatus = 'modified' | 'added' | 'deleted' | 'renamed' | 'copied' | 'binary';

export interface DiffFile {
  /** Its first and last source lines (0-based). */
  first: number;
  last: number;
  /** As the patch names them, `a/` and `b/` taken off; null where the patch names none (`/dev/null`). */
  oldPath: string | null;
  newPath: string | null;
  status: DiffFileStatus;
  added: number;
  removed: number;
  /** A hunk's lines didn't match its `@@` counts: it was read by the lines' prefixes. */
  mismatch: boolean;
}

export interface DiffCommit {
  first: number;
  subject: string;
  author: string;
  date: string;
}

export interface DiffIndex {
  lines: number;
  /** Per line, an index into `DIFF_LINE_KINDS`. */
  kinds: Uint8Array;
  /** Per line, its number in the old and the new file; 0 where it has none. */
  oldNumbers: Uint32Array;
  newNumbers: Uint32Array;
  /** Where each line starts in the text, and one past the end: `lines + 1` entries. */
  starts: Uint32Array;
  files: DiffFile[];
  commits: DiffCommit[];
}

export type DiffParse = { state: 'diff'; diff: DiffIndex } | { state: 'none' } | { state: 'too-large' };

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
const HEX40 = /^[0-9a-f]{40}$/;

/** A path as `---`, `+++` or a rename line names it: the tab and timestamp, quotes and `a/` `b/` off. */
function pathOf(raw: string, prefix: 'a/' | 'b/' | null): string | null {
  let path = raw;
  const tab = path.indexOf('\t');
  if (tab >= 0) path = path.slice(0, tab);
  if (path.length >= 2 && path.startsWith('"') && path.endsWith('"')) path = path.slice(1, -1);
  if (path === '/dev/null') return null;
  if (prefix && path.startsWith(prefix)) path = path.slice(2);
  return path;
}

/** `diff --git a/x b/y`: the two paths, split at the last ` b/` (git's own names can't be told apart better). */
function gitPaths(rest: string): [string | null, string | null] {
  const split = rest.lastIndexOf(' b/');
  if (!rest.startsWith('a/') || split < 0) return [null, null];
  return [rest.slice(2, split), rest.slice(split + 3)];
}

/** `[PATCH 2/3] Fix it` → `Fix it`. */
function subjectOf(raw: string): string {
  const text = raw.trim();
  if (!text.startsWith('[')) return text;
  const close = text.indexOf(']');
  return close < 0 ? text : text.slice(close + 1).trim();
}

export function indexDiff(text: string, { maxLines = DIFF_MAX_LINES }: { maxLines?: number } = {}): DiffParse {
  // Line starts first: the count decides the limit before any work per line.
  let count = 1;
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) count++;
  if (text.endsWith('\n')) count--;
  if (count > maxLines) return { state: 'too-large' };
  const starts = new Uint32Array(count + 1);
  for (let line = 1, at = text.indexOf('\n'); line < count; line++, at = text.indexOf('\n', at + 1)) starts[line] = at + 1;
  starts[count] = text.length;

  const kinds = new Uint8Array(count);
  const oldNumbers = new Uint32Array(count);
  const newNumbers = new Uint32Array(count);
  const files: DiffFile[] = [];
  const commits: DiffCommit[] = [];
  const lineAt = (line: number) => {
    let end = line + 1 < count ? starts[line + 1]! - 1 : text.length;
    if (end > starts[line]! && text.charCodeAt(end - 1) === 0x0d) end--;
    if (line + 1 === count && text.endsWith('\n')) end = Math.min(end, text.length - 1);
    return text.slice(starts[line]!, Math.max(starts[line]!, end));
  };

  // Assigned in startFile too: declared wide, so the checks below are not narrowed to null.
  let file = null as DiffFile | null;
  let fileHasHunks = false;
  let oldLeft = 0;
  let newLeft = 0;
  let oldNo = 0;
  let newNo = 0;
  let commit: DiffCommit | null = null;
  /** Inside a commit's mail or log headers, then its message (until its files start). */
  let commitPart: 'headers' | 'message' | null = null;
  let logStyle = false;
  let binaryData = false;
  let sawDiff = false;

  const startFile = (line: number, oldPath: string | null, newPath: string | null) => {
    if (file) file.last = line - 1;
    file = { first: line, last: line, oldPath, newPath, status: 'modified', added: 0, removed: 0, mismatch: false };
    files.push(file);
    fileHasHunks = false;
    oldLeft = newLeft = 0;
    commitPart = null;
    binaryData = false;
    sawDiff = true;
  };

  for (let line = 0; line < count; line++) {
    const text = lineAt(line);
    const first = text.charCodeAt(0);

    if (oldLeft > 0 || newLeft > 0) {
      // ' ' context ('' too: some tools strip a context line's trailing space), '-', '+', '\'.
      if (first === 0x20 || text === '') {
        kinds[line] = CONTEXT;
        oldNumbers[line] = oldNo++;
        newNumbers[line] = newNo++;
        oldLeft--;
        newLeft--;
        continue;
      }
      if (first === 0x2d && oldLeft > 0 && !(text.startsWith('--- ') && lineAt(line + 1).startsWith('+++ '))) {
        kinds[line] = REMOVED;
        oldNumbers[line] = oldNo++;
        oldLeft--;
        file!.removed++;
        continue;
      }
      if (first === 0x2b && newLeft > 0) {
        kinds[line] = ADDED;
        newNumbers[line] = newNo++;
        newLeft--;
        file!.added++;
        continue;
      }
      if (first === 0x5c) {
        kinds[line] = NO_NEWLINE;
        continue;
      }
      // The hunk ended before its counts did.
      file!.mismatch = true;
      oldLeft = newLeft = 0;
    }

    if (first === 0x5c && line > 0 && (kinds[line - 1] === CONTEXT || kinds[line - 1] === ADDED || kinds[line - 1] === REMOVED)) {
      kinds[line] = NO_NEWLINE;
      continue;
    }

    if (binaryData) {
      // Its data runs to a blank line, unless the reverse block (`literal`, `delta`) follows it.
      const next = lineAt(line + 1);
      if (text === '' && !next.startsWith('literal ') && !next.startsWith('delta ')) binaryData = false;
      kinds[line] = BINARY;
      continue;
    }

    if (text.startsWith('diff --git ')) {
      const [oldPath, newPath] = gitPaths(text.slice(11));
      startFile(line, oldPath, newPath);
      kinds[line] = FILE;
      continue;
    }
    if (text.startsWith('diff ') || text.startsWith('Index: ')) {
      startFile(line, null, text.startsWith('Index: ') ? text.slice(7) : null);
      kinds[line] = FILE;
      continue;
    }
    if (text.startsWith('--- ') && lineAt(line + 1).startsWith('+++ ')) {
      // A `---` with no `diff` line before it (GNU diff -u), or after a file's hunks: a new file.
      if (!file || fileHasHunks || (file as DiffFile).first < line - 12) startFile(line, null, null);
      const current = file!;
      // git's `a/` and `b/`: under a `diff --git` line, or (other tools) when both sides have them.
      const oldRaw = text.slice(4);
      const newRaw = lineAt(line + 1).slice(4);
      const prefixed = lineAt(current.first).startsWith('diff --git ') || ((oldRaw.startsWith('a/') || oldRaw.startsWith('/dev/null')) && (newRaw.startsWith('b/') || newRaw.startsWith('/dev/null')));
      const oldPath = pathOf(oldRaw, prefixed ? 'a/' : null);
      const newPath = pathOf(newRaw, prefixed ? 'b/' : null);
      if (oldPath === null && current.status !== 'binary') current.status = 'added';
      if (newPath === null && current.status !== 'binary') current.status = 'deleted';
      if (current.status !== 'renamed' && current.status !== 'copied') {
        current.oldPath = oldPath ?? current.oldPath;
        current.newPath = newPath ?? current.newPath;
      }
      if (oldPath === null) current.oldPath = null;
      if (newPath === null) current.newPath = null;
      kinds[line] = FILE;
      kinds[line + 1] = FILE;
      line++;
      continue;
    }
    const hunk = text.startsWith('@@ ') ? HUNK_HEADER.exec(text) : null;
    if (hunk) {
      if (!file) startFile(line, null, null);
      fileHasHunks = true;
      oldNo = Number(hunk[1]);
      newNo = Number(hunk[3]);
      oldLeft = hunk[2] === undefined ? 1 : Number(hunk[2]);
      newLeft = hunk[4] === undefined ? 1 : Number(hunk[4]);
      // An empty side starts at the line before it (`@@ -0,0 +1,3 @@`).
      if (oldLeft === 0) oldNo++;
      if (newLeft === 0) newNo++;
      kinds[line] = HUNK;
      continue;
    }

    if (file && !fileHasHunks) {
      const meta = metaLine(text);
      if (meta) {
        kinds[line] = META;
        const current: DiffFile = file;
        if (meta.status) current.status = meta.status;
        if (meta.oldPath !== undefined) current.oldPath = meta.oldPath;
        if (meta.newPath !== undefined) current.newPath = meta.newPath;
        continue;
      }
      if (text.startsWith('Binary files ') && text.endsWith(' differ')) {
        kinds[line] = BINARY;
        file.status = 'binary';
        continue;
      }
      if (text === 'GIT binary patch') {
        kinds[line] = BINARY;
        file.status = 'binary';
        binaryData = true;
        continue;
      }
      if (/^=+$/.test(text) && lineAt(file.first).startsWith('Index: ')) {
        kinds[line] = META;
        continue;
      }
    }

    // format-patch's signature (`-- ` and git's version) ends the last file.
    if (text === '-- ' && file) {
      file.last = line - 1;
      file = null;
      kinds[line] = OTHER;
      continue;
    }

    // A commit: `git format-patch` (mail) or `git log -p` / `git show`.
    const mailStart = text.startsWith('From ') && HEX40.test(text.slice(5, 45));
    const logStart = text.startsWith('commit ') && HEX40.test(text.slice(7, 47));
    if (mailStart || logStart) {
      if (file) file.last = line - 1;
      file = null;
      commit = { first: line, subject: '', author: '', date: '' };
      commits.push(commit);
      commitPart = 'headers';
      logStyle = logStart;
      kinds[line] = COMMIT;
      continue;
    }
    if (commit && commitPart === 'headers') {
      if (text === '') {
        commitPart = 'message';
        kinds[line] = MESSAGE;
        continue;
      }
      kinds[line] = COMMIT;
      if (text.startsWith('From: ') || text.startsWith('Author: ')) commit.author = text.slice(text.indexOf(':') + 1).trim();
      else if (text.startsWith('Date: ') || text.startsWith('Date:   ')) commit.date = text.slice(5).trim();
      else if (text.startsWith('Subject: ')) commit.subject = subjectOf(text.slice(9));
      else if (first === 0x20 && commit.subject && !logStyle) commit.subject += ' ' + text.trim();
      continue;
    }
    if (commit && commitPart === 'message') {
      kinds[line] = MESSAGE;
      if (logStyle && !commit.subject && text.trim()) commit.subject = text.trim();
      continue;
    }

    kinds[line] = OTHER;
  }
  if (file) (file as DiffFile).last = count - 1;
  // The text ended inside a hunk.
  if ((oldLeft > 0 || newLeft > 0) && files.length > 0) files[files.length - 1]!.mismatch = true;

  if (!sawDiff) return { state: 'none' };
  return { state: 'diff', diff: { lines: count, kinds, oldNumbers, newNumbers, starts, files, commits } };
}

/** git's extended header lines, and what each says about the file. */
function metaLine(text: string): { status?: DiffFileStatus; oldPath?: string | null; newPath?: string | null } | null {
  if (text.startsWith('index ') || text.startsWith('old mode ') || text.startsWith('new mode ') || text.startsWith('similarity index ') || text.startsWith('dissimilarity index ')) return {};
  if (text.startsWith('new file mode ')) return { status: 'added', oldPath: null };
  if (text.startsWith('deleted file mode ')) return { status: 'deleted', newPath: null };
  if (text.startsWith('rename from ')) return { status: 'renamed', oldPath: pathOf(text.slice(12), null) };
  if (text.startsWith('rename to ')) return { status: 'renamed', newPath: pathOf(text.slice(10), null) };
  if (text.startsWith('copy from ')) return { status: 'copied', oldPath: pathOf(text.slice(10), null) };
  if (text.startsWith('copy to ')) return { status: 'copied', newPath: pathOf(text.slice(8), null) };
  return null;
}
