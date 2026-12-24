import { describe, expect, it } from 'vitest';
import { anchorLine } from './anchor-line';

const outline = [{ depth: 1, text: 'Top', id: 'user-content-top', line: 1 }, { depth: 2, text: 'Scope', id: 'user-content-scope', line: 5 }];

describe('anchorLine', () => {
  it("finds a heading's line, a tag's by id or name, and the top", () => {
    const text = '# Top\n\n<a name="old">x</a> <b id=\'new\'>y</b>\n\n## Scope\n';
    expect(anchorLine(text, outline, 'scope')).toBe(5);
    expect(anchorLine(text, outline, 'old')).toBe(3);
    expect(anchorLine(text, outline, 'new')).toBe(3);
    expect(anchorLine(text, outline, '')).toBe(1);
    expect(anchorLine(text, outline, 'gone')).toBeNull();
  });
});
