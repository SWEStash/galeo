import { describe, expect, it } from 'vitest';
import { indexDiff } from '../../shared/diff-index';
import { createDiffModel, diffOutline, type DiffModel } from './diff-model';

function diffModel(text: string): DiffModel {
  const parsed = indexDiff(text);
  if (parsed.state !== 'diff') throw new Error(parsed.state);
  return createDiffModel(text, parsed.diff);
}

const PATCH = [
  'From 0123456789abcdef0123456789abcdef01234567 Mon Sep 17 00:00:00 2001',
  'From: Tester <t@example.com>',
  'Date: Thu, 3 Dec 2026 14:03:13 -0300',
  'Subject: [PATCH 1/2] Fix the thing',
  '',
  'Body.',
  '---',
  'diff --git a/src/x.ts b/src/x.ts',
  'index 1..2 100644',
  '--- a/src/x.ts',
  '+++ b/src/x.ts',
  '@@ -4,3 +4,3 @@ function f() {',
  ' same',
  '-\told',
  '+\tnew',
  ' end',
  'diff --git a/a.md b/b.md',
  'similarity index 90%',
  'rename from a.md',
  'rename to b.md',
  '',
].join('\n');

describe('diff model', () => {
  it('turns each line into a row: numbers, the mark for its change, the text without its prefix', () => {
    const model = diffModel(PATCH);
    expect(model.row(12)).toEqual({ kind: 'context', oldNumber: '4', newNumber: '4', mark: '', text: 'same' });
    expect(model.row(13)).toEqual({ kind: 'removed', oldNumber: '5', newNumber: '', mark: '−', text: '\told' });
    expect(model.row(14)).toEqual({ kind: 'added', oldNumber: '', newNumber: '5', mark: '+', text: '\tnew' });
    expect(model.row(11)).toMatchObject({ kind: 'hunk', text: '@@ -4,3 +4,3 @@ function f() {', mark: '' });
    expect(model.row(8)).toMatchObject({ kind: 'meta', text: 'index 1..2 100644' });
  });

  it("shows a file's first line as its header: path, status, counts; a rename as old → new", () => {
    const model = diffModel(PATCH);
    expect(model.row(7)).toMatchObject({ kind: 'file', text: 'src/x.ts   +1 −1' });
    expect(model.row(16)).toMatchObject({ kind: 'file', text: 'a.md → b.md   renamed   +0 −0' });
    expect(model.fileTitle(model.files[1]!)).toEqual({ path: 'a.md → b.md', status: 'renamed', counts: '+0 −0' });
  });

  it("shows a commit's first line as its subject, author and date; its message as text", () => {
    const model = diffModel(PATCH);
    expect(model.row(0)).toMatchObject({ kind: 'commit', text: 'Fix the thing   Tester <t@example.com>, Thu, 3 Dec 2026 14:03:13 -0300' });
    expect(model.row(1)).toMatchObject({ kind: 'meta', text: 'From: Tester <t@example.com>' });
    expect(model.row(5)).toMatchObject({ kind: 'message', text: 'Body.' });
  });

  it('finds the file a line is in, none before the first or in a commit header', () => {
    const model = diffModel(PATCH);
    expect(model.fileAt(3)).toBeNull();
    expect(model.fileAt(13)?.newPath).toBe('src/x.ts');
    expect(model.fileAt(18)?.newPath).toBe('b.md');
  });

  it('says when a hunk did not match its counts, and how wide the widest line is', () => {
    const model = diffModel('--- a/x\n+++ b/x\n@@ -1,4 +1,4 @@\n-a\n+b\n');
    expect(model.row(0).text).toBe("x   counts don't match   +1 −1");
    expect(model.widest).toBe(15);
  });

  it('clips a very long line to keep a row cheap to lay out', () => {
    const model = diffModel(`@@ -1 +1 @@\n-a\n+${'x'.repeat(5000)}\n`);
    expect(model.row(2).text).toHaveLength(2000 - 1);
    expect(model.widest).toBe(2000);
  });

  it('outlines the commits, each one\'s files under it, by line', () => {
    const model = diffModel(PATCH);
    expect(diffOutline(model)).toEqual([
      { depth: 1, text: 'Fix the thing', id: 'diff-line-1', line: 1 },
      { depth: 2, text: 'src/x.ts', id: 'diff-line-8', line: 8 },
      { depth: 2, text: 'a.md → b.md (renamed)', id: 'diff-line-17', line: 17 },
    ]);
    expect(diffOutline(model)).toBe(diffOutline(model));
    expect(diffOutline(diffModel('--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n')).map((entry) => [entry.depth, entry.text])).toEqual([[1, 'x']]);
  });
});
