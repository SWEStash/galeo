import { describe, expect, it } from 'vitest';
import { shortenTarget } from '../../../src/shared/shorten';

describe('shortenTarget', () => {
  it('leaves a target that fits as it is', () => {
    expect(shortenTarget('https://example.org/a', 30)).toBe('https://example.org/a');
    expect(shortenTarget('x'.repeat(30), 30)).toBe('x'.repeat(30));
  });

  it('cuts the middle, keeping the domain and the file name', () => {
    const shown = shortenTarget(`https://example.org/${'deep/'.repeat(40)}report.html`, 60);
    expect(shown).toMatch(/^https:\/\/example\.org\/.*….*\/report\.html$/);
    expect(shown).toHaveLength(60);
    expect(shortenTarget(`~/${'folder/'.repeat(30)}plan.md#scope`, 40)).toMatch(/^~\/folder.*….*plan\.md#scope$/);
  });

  it('never cuts inside a host, which would hide whose it is', () => {
    const host = `https://github.com.${'a'.repeat(60)}.evil.example`;
    expect(shortenTarget(`${host}/login`, 40)).toBe(`${host}…`);
    expect(shortenTarget(`https://github.com@${'b'.repeat(50)}.example/${'c'.repeat(50)}`, 40)).toBe(`https://github.com@${'b'.repeat(50)}.example…`);
  });
});
