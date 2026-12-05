import { describe, expect, it } from 'vitest';
import { notesMarkdown } from './copy-text';

const placed = (line: number, end: number, quote: string, text: string, gone = false) => ({ id: `${line}`, line, end, quote, text, at: 1, gone });

describe('notesMarkdown', () => {
  it('writes the path, then a numbered item per note in document order with its line, quote and words', () => {
    const notes = [placed(9, 10, 'Then drop\nthe old table.', 'Not before the backup.\nSee step 1.'), placed(6, 6, 'Backfill orders in batches of 10 000.', 'Batches of 1 000.')];
    expect(notesMarkdown('/home/me/work/plan.md', notes)).toBe(
      [
        'Notes on `/home/me/work/plan.md`',
        '',
        '1. Line 6:',
        '   > Backfill orders in batches of 10 000.',
        '',
        '   Batches of 1 000.',
        '',
        '2. Lines 9–10:',
        '   > Then drop',
        '   > the old table.',
        '',
        '   Not before the backup.',
        '   See step 1.',
        '',
      ].join('\n'),
    );
  });

  it('says when a note’s text is no longer in the file', () => {
    expect(notesMarkdown('/a.md', [placed(3, 3, 'gone text', 'why', true)])).toContain('1. Line 3 (text no longer in the file):\n');
  });

  it('indents past the number of a two-digit item, and fences a path holding a backtick', () => {
    const many = Array.from({ length: 10 }, (_, i) => placed(i + 1, i + 1, `q${i}`, `n${i}`));
    expect(notesMarkdown('/a`b.md', many)).toMatch(/^Notes on `` \/a`b\.md ``\n[\s\S]*\n10\. Line 10:\n {4}> q9\n\n {4}n9\n$/);
  });
});
