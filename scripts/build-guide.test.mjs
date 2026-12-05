import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeTempTree as tree } from '../tests/helpers/index.ts';
import { buildGuide, placeLink, readNav } from './build-guide.mjs';

const INDEX = '# Guide\n\n## Start\n\n- [One](one.md): the first\n- [Two](two.md)\n';
const BASE = {
  'docs/guide/README.md': INDEX,
  'docs/guide/one.md': '# Page one\n\n## A part\n',
  'docs/guide/two.md': '# Page two\n',
  'docs/development.md': '# Development\n',
  'docs/decisions/ADR-001.md': '# ADR\n',
  'site/screenshots/shot.png': 'png',
};

function build(files = {}) {
  const root = tree({ ...BASE, ...files });
  const out = path.join(root, 'out');
  const written = buildGuide(root, out);
  return { written, page: (name) => readFileSync(path.join(out, name), 'utf8') };
}

describe('placeLink', () => {
  const place = (target) => placeLink(tree(BASE), target);

  it('sends a guide page to its .html, and the README to the index', () => {
    expect(place('one.md#a-part')).toBe('one.html#a-part');
    expect(place('README.md')).toBe('index.html');
  });

  it("sends a file under site/ to the site's own copy", () => {
    expect(place('../../site/screenshots/shot.png')).toBe('../screenshots/shot.png');
  });

  it('sends any other repository path to GitHub, as a file or a folder', () => {
    expect(place('../development.md#setup')).toBe('https://github.com/SWEStash/galeo/blob/main/docs/development.md#setup');
    expect(place('../decisions/')).toBe('https://github.com/SWEStash/galeo/tree/main/docs/decisions');
  });

  it('leaves web links and anchors as they are', () => {
    expect(place('https://example.org/a.md')).toBe('https://example.org/a.md');
    expect(place('#a-part')).toBe('#a-part');
  });

  it('refuses a link to nothing in the repository, or outside it', () => {
    expect(() => place('gone.md')).toThrow('a link to gone.md points at nothing in the repository');
    expect(() => place('../../../outside.md')).toThrow('points at nothing');
  });
});

describe('readNav', () => {
  it("takes the README's groups and the pages each lists, in order", () => {
    expect(readNav('# G\n\nIntro [x](x.md).\n\n## A\n\n- [One](one.md): text\n\n## B\n\n- [`Two`](two.md#part)\n')).toEqual([
      { title: 'A', pages: [{ file: 'one.md', title: 'One' }] },
      { title: 'B', pages: [{ file: 'two.md', title: 'Two' }] },
    ]);
  });
});

describe('buildGuide', () => {
  it('writes each page and the index, titled by its first heading', () => {
    const { written, page } = build();
    expect(written.sort()).toEqual(['index.html', 'one.html', 'two.html']);
    expect(page('one.html')).toContain('<title>Page one · galeo user guide</title>');
    expect(page('one.html')).toContain('<h2 id="a-part">A part</h2>');
  });

  it('carries a CSP that allows no script', () => {
    const csp = build().page('one.html').match(/Content-Security-Policy" content="([^"]+)"/)[1];
    expect(csp).toContain("default-src 'none'");
    expect(csp).not.toContain('script-src');
  });

  it('marks the current page in the sidebar and links the pages before and after it', () => {
    const html = build().page('one.html');
    expect(html).toContain('<a href="one.html" aria-current="page">One</a>');
    expect(html).toContain('<a rel="next" href="two.html"><span>Next</span> Two</a>');
    expect(html).not.toContain('rel="prev"');
  });

  it('drops script and event handlers, and keeps a picture', () => {
    const html = build({
      'docs/guide/one.md':
        '# One\n\n<script>alert(1)</script>\n\n<p onclick="x()">Hi</p>\n\n<picture>\n  <source srcset="../../site/screenshots/shot.png" media="(prefers-color-scheme: dark)">\n  <img src="../../site/screenshots/shot.png" alt="Shot">\n</picture>\n',
    }).page('one.html');
    const article = html.slice(html.indexOf('<article>'), html.indexOf('</article>'));
    expect(article).not.toContain('<script');
    expect(article).not.toContain('onclick');
    expect(article).toContain('<source srcset="../screenshots/shot.png" media="(prefers-color-scheme: dark)">');
    expect(article).toContain('<img src="../screenshots/shot.png" alt="Shot">');
  });

  it('refuses a page the sidebar leaves out, or a sidebar entry with no page', () => {
    expect(() => build({ 'docs/guide/three.md': '# Three\n' })).toThrow("docs/guide/README.md doesn't list three.md");
    expect(() => build({ 'docs/guide/README.md': `${INDEX}- [Gone](gone.md)\n` })).toThrow("lists pages that don't exist: gone.md");
  });

  it('names the page that holds a link it cannot place', () => {
    expect(() => build({ 'docs/guide/two.md': '# Two\n\n[gone](gone.md)\n' })).toThrow('docs/guide/two.md: a link to gone.md');
  });

  it('escapes a title it puts in the page frame', () => {
    expect(build({ 'docs/guide/two.md': '# A `<b>` & "c"\n' }).page('two.html')).toContain('<title>A &lt;b&gt; &amp; &quot;c&quot; · galeo user guide</title>');
  });
});
