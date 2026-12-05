import { describe, expect, it } from 'vitest';
import { blockAt, blockTarget, capQuote, linesTarget, rangeTarget } from './note-target';

function article(html: string) {
  const element = document.createElement('article');
  element.innerHTML = html;
  document.body.replaceChildren(element);
  return element;
}
const HTML = '<p data-src-line="1" data-src-end="2">Step <strong>one</strong>\nwrapped.</p><ul data-src-line="4" data-src-end="5"><li data-src-line="4">a</li><li data-src-line="5">b</li></ul>';

describe('note targets', () => {
  it('finds the innermost block holding a line', () => {
    const doc = article(HTML);
    expect(blockAt(doc, 5)).toBe(doc.querySelector('li + li'));
    expect(blockAt(doc, 2)).toBe(doc.querySelector('p'));
    expect(blockAt(doc, 3)).toBeNull();
  });

  it('quotes a block’s text on one line, with its lines', () => {
    expect(blockTarget(article(HTML).querySelector('p')!)).toEqual({ quote: 'Step one wrapped.', line: 1, end: 2 });
  });

  it('takes a selection from its first block’s line to its last block’s', () => {
    const doc = article(HTML);
    const range = document.createRange();
    range.setStart(doc.querySelector('strong')!.firstChild!, 0);
    range.setEnd(doc.querySelector('li + li')!.firstChild!, 1);
    expect(rangeTarget(range)).toEqual({ quote: expect.stringContaining('one'), line: 1, end: 5 });
  });

  it('quotes source lines, and nothing for a blank one', () => {
    const lines = ['# Plan', '', 'Step 1  '];
    const text = (line: number) => lines[line - 1]!;
    expect(linesTarget(text, 3)).toEqual({ quote: 'Step 1', line: 3, end: 3 });
    expect(linesTarget(text, 2)).toBeNull();
  });

  it('cuts a long quote at the cap with an ellipsis', () => {
    const cut = capQuote('x'.repeat(3000));
    expect(cut).toHaveLength(2000);
    expect(cut.endsWith('…')).toBe(true);
  });
});
