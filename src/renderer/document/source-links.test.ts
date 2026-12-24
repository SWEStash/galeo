import { markdown } from '@codemirror/lang-markdown';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { extractReferences } from '../../shared/markdown/references';
import { linkAt } from './source-links';

const state = (doc: string) => EditorState.create({ doc, extensions: markdown() });
/** The link on the character `at` marks in the text (its first occurrence). */
const on = (doc: string, at: string) => linkAt(state(doc), doc.indexOf(at));

describe('linkAt', () => {
  it.each([
    ['[a](next.md#scope "Title")', 'next.md', 'next.md#scope'],
    ['[a](<two words.md>)', 'two', 'two%20words.md'],
    ['[a](caf\u00e9/\u{1f600}.md)', 'caf', 'caf%C3%A9/%F0%9F%98%80.md'],
    ['[a](one\\_two.md?a=1&amp;b=100%)', 'one', 'one_two.md?a=1&b=100%25'],
    ['[a](a%20b.md)', '%20', 'a%20b.md'],
    ['[a](#intro)', '#intro', '#intro'],
    ['[a][r]\n\n[r]: ref.md', 'ref.md', 'ref.md'],
    ['<https://example.org/x>', 'example', 'https://example.org/x'],
    ['<me@example.org>', 'me@', 'mailto:me@example.org'],
    ['see https://example.org/x_(y), then', 'example', 'https://example.org/x_(y)'],
    ['(https://example.org/x).', 'example', 'https://example.org/x'],
    ['at www.example.org/x!', 'example', 'http://www.example.org/x'],
    ['[![pic](p.png)](big.md)', 'big', 'big.md'],
    ['> - [a](deep.md)', 'deep', 'deep.md'],
  ])('finds the target in %s, spelled as main finds it in the document', (doc, at, href) => {
    expect(on(doc, at)?.href).toBe(href);
    expect(extractReferences(doc).links).toContain(href);
  });

  it('covers the target alone, up to its last character', () => {
    const doc = 'go [text](next.md) on';
    const { from, to } = on(doc, 'next')!;
    expect(doc.slice(from, to)).toBe('next.md');
    expect(linkAt(state(doc), to - 1)).not.toBeNull();
    for (const outside of [from - 1, to, doc.indexOf('text'), 0, doc.length]) expect(linkAt(state(doc), outside)).toBeNull();
  });

  it.each([
    ['`https://example.org`', 'example'],
    ['```\nhttps://example.org\n```', 'example'],
    ['    https://example.org', 'example'],
    ['<!-- https://example.org -->', 'example'],
    ['![pic](p.png)', 'p.png'],
    ['[https://shown.example](https://real.example)', 'shown'],
    ['xhttps://example.org', 'example'],
    ['plain text', 'plain'],
  ])('finds none in %s', (doc, at) => {
    expect(on(doc, at)).toBeNull();
  });
});
