import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADDED, BINARY, COMMIT, CONTEXT, DIFF_LINE_KINDS, FILE, HUNK, indexDiff, MESSAGE, META, NO_NEWLINE, OTHER, REMOVED, type DiffIndex } from '../../../src/shared/diff-index';

const fixture = (name: string) => readFileSync(path.resolve(import.meta.dirname, '../../fixtures/diff', name), 'utf8');
const diffOf = (text: string): DiffIndex => {
  const parsed = indexDiff(text);
  if (parsed.state !== 'diff') throw new Error(`not a diff: ${parsed.state}`);
  return parsed.diff;
};
const lineText = (text: string, diff: DiffIndex, line: number) => text.slice(diff.starts[line], diff.starts[line + 1]).replace(/\r?\n$/, '');
const kindsOf = (diff: DiffIndex) => [...diff.kinds].map((kind) => DIFF_LINE_KINDS[kind]);

describe('indexDiff', () => {
  it('reads git diff output: files, hunks, numbers on both sides', () => {
    const text = fixture('change.diff');
    const diff = diffOf(text);
    expect(diff.files.map((file) => [file.oldPath, file.newPath, file.status, file.added, file.removed])).toEqual([
      ['a.txt', 'a.txt', 'modified', 2, 1],
      [null, 'added.md', 'added', 1, 0],
      ['deleted.txt', null, 'deleted', 0, 1],
      ['img.bin', 'img.bin', 'binary', 0, 0],
      ['old-name.md', 'new-name.md', 'renamed', 0, 0],
    ]);
    expect(kindsOf(diff).slice(0, 8)).toEqual(['file', 'meta', 'file', 'file', 'hunk', 'context', 'removed', 'added']);
    // "-two" is old line 2; "+TWO" new line 2; "eight" is 8 on both; "+nine" new 9.
    expect([diff.oldNumbers[6], diff.newNumbers[6]]).toEqual([2, 0]);
    expect([diff.oldNumbers[7], diff.newNumbers[7]]).toEqual([0, 2]);
    expect([diff.oldNumbers[13], diff.newNumbers[13]]).toEqual([8, 8]);
    expect(lineText(text, diff, 14)).toBe('+nine');
    expect([diff.kinds[14], diff.newNumbers[14], diff.kinds[15]]).toEqual([ADDED, 9, NO_NEWLINE]);
    expect(diff.files[0]!.mismatch).toBe(false);
    // Each file runs to the line before the next.
    expect(diff.files.map((file) => [file.first, file.last])).toEqual([
      [0, 15],
      [16, 22],
      [23, 29],
      [30, 32],
      [33, 36],
    ]);
  });

  it('numbers an empty side from the line before it, and a one-line hunk with no count', () => {
    const text = fixture('change.diff');
    const diff = diffOf(text);
    const fresh = diff.files[1]!;
    expect(lineText(text, diff, fresh.last)).toBe('+fresh');
    expect([diff.oldNumbers[fresh.last], diff.newNumbers[fresh.last]]).toEqual([0, 1]);
    const gone = diff.files[2]!;
    expect([diff.kinds[gone.last], diff.oldNumbers[gone.last], diff.newNumbers[gone.last]]).toEqual([REMOVED, 1, 0]);
  });

  it('reads a git binary patch to its end, both of its blocks', () => {
    const diff = diffOf(fixture('binary.diff'));
    expect(diff.files[0]!.status).toBe('binary');
    expect(kindsOf(diff)).toEqual(['file', 'meta', 'binary', 'binary', 'binary', 'binary', 'binary', 'binary', 'binary']);
  });

  it('reads git format-patch: the commit, its message and stat, then its files', () => {
    const text = fixture('change.patch');
    const diff = diffOf(text);
    expect(diff.commits).toEqual([{ first: 0, subject: 'Change several files', author: 'Tester <t@example.com>', date: 'Thu, 3 Dec 2026 14:03:13 -0300' }]);
    expect([diff.kinds[0], diff.kinds[1], diff.kinds[3], diff.kinds[4], diff.kinds[5], diff.kinds[6], diff.kinds[7]]).toEqual([COMMIT, COMMIT, COMMIT, MESSAGE, MESSAGE, MESSAGE, MESSAGE]);
    expect(diff.files).toHaveLength(5);
    expect(lineText(text, diff, diff.files[0]!.first)).toBe('diff --git a/a.txt b/a.txt');
    // git's signature after the last file is not part of it.
    const signature = Array.from({ length: diff.lines }, (_, line) => lineText(text, diff, line)).indexOf('-- ');
    expect(signature).toBeGreaterThan(0);
    expect(diff.files.at(-1)!.last).toBe(signature - 1);
    expect(diff.kinds[signature]).toBe(OTHER);
  });

  it('reads git log -p: the commit header and its indented message', () => {
    const text = fixture('show.patch');
    const diff = diffOf(text);
    expect(diff.commits[0]).toEqual({ first: 0, subject: 'Change several files', author: 'Tester <t@example.com>', date: 'Thu Dec 3 14:03:13 2026 -0300' });
    expect(kindsOf(diff).slice(0, 7)).toEqual(['commit', 'commit', 'commit', 'message', 'message', 'message', 'message']);
    expect(diff.files).toHaveLength(5);
  });

  it('reads GNU diff -u: no diff line, paths with timestamps', () => {
    const diff = diffOf(fixture('gnu.diff'));
    expect(diff.files).toEqual([{ first: 0, last: 5, oldPath: 'old/notes.txt', newPath: 'new/notes.txt', status: 'modified', added: 1, removed: 1, mismatch: false }]);
    expect([...diff.kinds]).toEqual([FILE, FILE, HUNK, CONTEXT, REMOVED, ADDED]);
  });

  it('reads CRLF lines the same, the line starts still counting the CR', () => {
    const lf = 'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n same\n-old\n+new\n';
    const crlf = lf.replace(/\n/g, '\r\n');
    const a = diffOf(lf);
    const b = diffOf(crlf);
    expect([...b.kinds]).toEqual([...a.kinds]);
    expect([...b.newNumbers]).toEqual([...a.newNumbers]);
    expect(b.starts[1]).toBe(a.starts[1]! + 1);
  });

  it('falls back to the prefixes when a hunk is shorter than its counts, and says so', () => {
    const text = 'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,5 +1,5 @@\n same\n-old\n+new\ndiff --git a/y b/y\n--- a/y\n+++ b/y\n@@ -1 +1 @@\n-a\n+b\n';
    const diff = diffOf(text);
    expect(diff.files.map((file) => [file.newPath, file.mismatch])).toEqual([
      ['x', true],
      ['y', false],
    ]);
    expect(diff.kinds[7]).toBe(FILE);
  });

  it('flags a hunk the text ends inside of, and takes off a/ and b/ when both sides have them with no diff line', () => {
    const diff = diffOf('--- a/x\n+++ b/x\n@@ -1,4 +1,4 @@\n-a\n+b\n');
    expect(diff.files[0]).toMatchObject({ oldPath: 'x', newPath: 'x', mismatch: true });
    expect(diffOf('--- a/x\n+++ other/x\n@@ -1 +1 @@\n-a\n+b\n').files[0]).toMatchObject({ oldPath: 'a/x', newPath: 'other/x', mismatch: false });
  });

  it('keeps text it does not know as plain lines in place: a preamble, a hunk with no headers', () => {
    const text = 'Here is the change we talked about.\n\n@@ -3 +3 @@\n-x\n+y\n';
    const diff = diffOf(text);
    expect([...diff.kinds]).toEqual([OTHER, OTHER, HUNK, REMOVED, ADDED]);
    expect(diff.files[0]).toMatchObject({ oldPath: null, newPath: null, added: 1, removed: 1 });
  });

  it('says "none" for text with no file and no hunk, and "too-large" past the line limit', () => {
    expect(indexDiff('just some notes\n--- not a header\n').state).toBe('none');
    expect(indexDiff('').state).toBe('none');
    expect(indexDiff('@@ -1 +1 @@\n-a\n+b\n', { maxLines: 2 }).state).toBe('too-large');
    expect(indexDiff('@@ -1 +1 @@\n-a\n+b\n', { maxLines: 3 }).state).toBe('diff');
  });

  it('a "---" line inside a hunk is a removed line, not a new file', () => {
    const diff = diffOf('@@ -1,2 +1,1 @@\n--- a heading rule\n same\n');
    expect([...diff.kinds]).toEqual([HUNK, REMOVED, CONTEXT]);
  });

  it('paths are data: quotes off, nothing else read into them', () => {
    const diff = diffOf('diff --git a/__proto__ b/constructor\nrename from "__proto__"\nrename to constructor\n');
    expect(diff.files[0]).toMatchObject({ oldPath: '__proto__', newPath: 'constructor', status: 'renamed' });
    expect(Object.getPrototypeOf(diff.files[0])).toBe(Object.prototype);
  });

  it('marks meta lines and the line kinds stay in range', () => {
    const diff = diffOf(fixture('change.diff'));
    expect(diff.kinds[1]).toBe(META);
    expect([...diff.kinds].every((kind) => kind < DIFF_LINE_KINDS.length)).toBe(true);
    expect(diff.kinds.includes(BINARY)).toBe(true);
  });
});
