import { describe, expect, it } from 'vitest';
import { markBlocks } from '../document/change-blocks';
import { clearNotedBlocks, markNotedBlocks } from './note-blocks';

function article(html: string) {
  const element = document.createElement('article');
  element.innerHTML = html;
  return element;
}
const HTML = '<p data-src-line="1">One</p><ul data-src-line="3" data-src-end="4"><li data-src-line="3"><p data-src-line="3">a</p></li><li data-src-line="4"><p data-src-line="4">b</p></li></ul>';

describe('markNotedBlocks', () => {
  it('tints the innermost blocks over a note and says so to a screen reader', () => {
    const doc = article(HTML);
    const found = markNotedBlocks(doc, [{ id: 'n', line: 4, end: 4 }]);
    expect([...doc.querySelectorAll('.galeo-noted')]).toEqual([doc.querySelector('li + li p')]);
    expect(found.get('n')).toBe(doc.querySelector('li + li p'));
    expect(found.get('n')!.getAttribute('aria-description')).toBe('has a note');
  });

  it('keeps change marks’ words beside the note’s, and clears only its own', () => {
    const doc = article(HTML);
    markBlocks(doc, { changed: [[1, 1]], removedAt: [] });
    markNotedBlocks(doc, [{ id: 'n', line: 1, end: 1 }]);
    const first = doc.querySelector('p')!;
    expect(first.getAttribute('aria-description')).toBe('changed, has a note');
    clearNotedBlocks(doc);
    expect(first.getAttribute('aria-description')).toBe('changed');
    expect(doc.querySelector('.galeo-noted')).toBeNull();
  });
});
