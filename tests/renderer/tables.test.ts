import { describe, expect, it } from 'vitest';
import { createRenderer } from '../../src/renderer/worker/pipeline/render';

/** The one-row table's cells as rendered, for a row's Markdown. */
const cells = async (...row: string[]) => {
  const { html } = await createRenderer().markdown(`|${' h |'.repeat(row.length)}\n|${'---|'.repeat(row.length)}\n| ${row.join(' | ')} |\n`);
  return [...html.matchAll(/<td[\s\S]*?<\/td>/g)].map(([cell]) => cell);
};
const token = (cell: string | undefined) => /data-galeo-token="(\w+)"/.exec(cell ?? '')?.[1] ?? null;

describe('markTables', () => {
  it.each([
    ['`REQ-AUTH-0012`', 'short'],
    [`\`${'a'.repeat(32)}\``, 'short'],
    [`\`${'a'.repeat(33)}\``, 'long'],
    ['https://example.org/a', 'short'],
    [`https://example.org/${'deep/'.repeat(9)}`, 'long'],
    ['[docs/a-b/plan.md](x.md)', 'short'],
    ['[my-plan.md](x.md)', 'short'],
    ['[www.example.org](https://example.org)', 'short'],
    ['[`some-code`](x.md)', 'short'],
    ['[the well-known plan](x.md)', null],
    ['[well-known](x.md)', null],
    ['plain-words', null],
  ])('%s: %s', async (markdown, mark) => {
    expect(token((await cells(markdown))[0])).toBe(mark);
  });

  it('marks a cell with a long line of words, not one with short lines or a long token alone', async () => {
    const marked = (await cells('A sentence that goes on for more than a label does, over a few lines.', 'A label that may wrap once or twice', 'one line that is short<br>two lines that are short<br>three of them', `https://example.org/${'x'.repeat(60)}`, 'a **bold and long** sentence, split in *parts* that only together are long enough')).map((cell) => cell.includes('data-galeo-text'));
    expect(marked).toEqual([true, false, false, false, true]);
  });

  it('leaves code and links outside tables alone', async () => {
    const { html } = await createRenderer().markdown('`REQ-1` and https://example.org\n');
    expect(html).not.toContain('data-galeo-');
  });
});
