// Builds the user guide (docs/guide/*.md) as the website's /docs/ pages (ADR-044): each page rendered as GitHub
// renders it, its links rewritten for the site, with a sidebar taken from the guide's README, between the site's
// menu bar and footer, copied from site/index.html so the site has one of each.
// `node scripts/build-guide.mjs <folder>` writes the pages there; `--check` builds into a temporary folder and
// fails on a link it can't place or a page the sidebar leaves out.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import rehypeSlug from 'rehype-slug';
import rehypeStringify from 'rehype-stringify';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';

const GUIDE = 'docs/guide';
const SITE = 'site';
const LANDING = 'site/index.html';
const REPO = 'https://github.com/SWEStash/galeo';
const EXTERNAL = /^[a-z][a-z0-9+.-]*:/i;
/** The site's CSP without script or frames: the guide's pages run nothing. */
const CSP = "default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'";

/** GitHub's allow-list, plus `picture` and `source` for screenshots that follow the theme. */
const SCHEMA = {
  ...defaultSchema,
  tagNames: [...defaultSchema.tagNames, 'picture', 'source'],
  attributes: { ...defaultSchema.attributes, source: ['srcSet', 'media'] },
};

const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function walk(node, visit) {
  visit(node);
  for (const child of node.children ?? []) walk(child, visit);
}

function textOf(node) {
  if (typeof node.value === 'string') return node.value;
  return (node.children ?? []).map(textOf).join('');
}

/** The served name of a guide page: `README.md` is the folder's index. */
const htmlName = (page) => (page === 'README.md' ? 'index.html' : page.replace(/\.md$/, '.html'));

/**
 * Where a link written in a guide page goes on the site: another page's `.html`, the site's own copy of a file
 * under `site/`, or the file on GitHub. Throws for a relative link to nothing in the repository.
 */
export function placeLink(root, target) {
  if (EXTERNAL.test(target) || target.startsWith('#') || target.startsWith('//')) return target;
  const [file, hash = ''] = target.split(/(?=#)/);
  const repoPath = path.posix.normalize(path.posix.join(GUIDE, file)).replace(/\/$/, '');
  if (repoPath.startsWith('../') || !existsSync(path.join(root, repoPath))) {
    throw new Error(`a link to ${target} points at nothing in the repository`);
  }
  if (path.posix.dirname(repoPath) === GUIDE && repoPath.endsWith('.md')) return htmlName(path.posix.basename(repoPath)) + hash;
  if (repoPath.startsWith(`${SITE}/`)) return `../${repoPath.slice(SITE.length + 1)}${hash}`;
  const kind = statSync(path.join(root, repoPath)).isDirectory() ? 'tree' : 'blob';
  return `${REPO}/${kind}/main/${repoPath}${hash}`;
}

function rewriteLinks(root, page) {
  const place = (target) => {
    try {
      return placeLink(root, target);
    } catch (error) {
      throw new Error(`${GUIDE}/${page}: ${error.message}`);
    }
  };
  return () => (tree) => {
    walk(tree, (node) => {
      if (node.type !== 'element') return;
      const p = node.properties;
      if (node.tagName === 'a' && typeof p.href === 'string') p.href = place(p.href);
      if (node.tagName === 'img' && typeof p.src === 'string') p.src = place(p.src);
      if (node.tagName === 'source' && typeof p.srcSet === 'string') p.srcSet = place(p.srcSet);
    });
  };
}

/**
 * A link of the landing page's menu bar or footer, as a page under /docs/ needs it: `docs/x.html` is a sibling,
 * `docs/` the guide's index, anything else on the site one folder up. Web links stay as they are.
 */
export function fromDocs(target) {
  if (EXTERNAL.test(target) || target.startsWith('//') || target.startsWith('/')) return target;
  if (target === 'docs/') return 'index.html';
  if (target.startsWith('docs/')) return target.slice('docs/'.length);
  return `../${target === './' ? '' : target}`;
}

/**
 * The landing page's menu bar and footer, rewritten for /docs/ (`fromDocs`), with the menu's *User guide* marked as
 * the section the page is in. Throws when the landing page has either missing.
 */
export function readChrome(html) {
  const part = (pattern, name) => {
    const found = html.match(pattern);
    if (!found) throw new Error(`${LANDING} has no ${name}`);
    return found[0].replace(/\b(href|src)="([^"]*)"/g, (_, attribute, value) => `${attribute}="${fromDocs(value)}"`);
  };
  const bar = part(/<header class="site-bar">[\s\S]*?<\/header>/, '<header class="site-bar">');
  const footer = part(/<footer class="site-footer">[\s\S]*?<\/footer>/, '<footer class="site-footer">');
  if (!bar.includes('<a href="index.html">')) throw new Error(`${LANDING}'s menu bar doesn't link to the user guide (docs/)`);
  return { bar: bar.replace('<a href="index.html">', '<a href="index.html" aria-current="true">'), footer };
}

/** The sidebar: the README's `## ` groups and the pages each lists, in order. */
export function readNav(markdown) {
  const tree = unified().use(remarkParse).parse(markdown);
  const groups = [];
  for (const node of tree.children) {
    if (node.type === 'heading' && node.depth === 2) groups.push({ title: textOf(node), pages: [] });
    if (node.type === 'list' && groups.length) {
      for (const item of node.children) {
        let link = null;
        walk(item, (n) => {
          if (!link && n.type === 'link' && !EXTERNAL.test(n.url)) link = n;
        });
        if (link) groups.at(-1).pages.push({ file: link.url.split('#')[0], title: textOf(link) });
      }
    }
  }
  return groups;
}

function renderNav(groups, current) {
  const item = ({ file, title }) => {
    const here = file === current ? ' aria-current="page"' : '';
    return `<li><a href="${escape(htmlName(file))}"${here}>${escape(title)}</a></li>`;
  };
  const list = groups
    .map((g) => `<li><span class="group">${escape(g.title)}</span><ul>${g.pages.map(item).join('')}</ul></li>`)
    .join('');
  const home = current === 'README.md' ? ' aria-current="page"' : '';
  return `<nav class="guide-nav" aria-label="User guide"><p><a href="index.html"${home}>Contents</a></p><ul>${list}</ul></nav>`;
}

function renderPage({ title, body, nav, previous, next, chrome }) {
  const step = (page, rel, label) =>
    page ? `<a rel="${rel}" href="${escape(htmlName(page.file))}"><span>${label}</span> ${escape(page.title)}</a>` : '';
  const pager = previous || next ? `<nav class="pager" aria-label="Previous and next">${step(previous, 'prev', 'Previous')}${step(next, 'next', 'Next')}</nav>` : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="${CSP}">
  <meta name="referrer" content="no-referrer">
  <title>${escape(title)} · galeo user guide</title>
  <link rel="icon" href="../galeo.svg" type="image/svg+xml">
  <link rel="stylesheet" href="../style.css">
</head>
<body class="guide">
  <a class="skip" href="#main">Skip to content</a>
  ${chrome.bar}
  <div class="guide-layout">
    ${nav}
    <main id="main">
      <article>
${body}
      </article>
      ${pager}
    </main>
  </div>
  ${chrome.footer}
</body>
</html>
`;
}

/** Builds every page of the guide under `root` into `out`; returns the files written, by served name. */
export function buildGuide(root, out) {
  const dir = path.join(root, GUIDE);
  const pages = readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
  const groups = readNav(readFileSync(path.join(dir, 'README.md'), 'utf8'));
  const landing = readFileSync(path.join(root, LANDING), 'utf8');
  const chrome = readChrome(landing);
  const order = groups.flatMap((g) => g.pages);
  const listed = new Set(order.map((p) => p.file));
  const missing = pages.filter((p) => p !== 'README.md' && !listed.has(p));
  if (missing.length) throw new Error(`${GUIDE}/README.md doesn't list ${missing.join(', ')}`);
  const unknown = order.filter((p) => !pages.includes(p.file)).map((p) => p.file);
  if (unknown.length) throw new Error(`${GUIDE}/README.md lists pages that don't exist: ${unknown.join(', ')}`);

  mkdirSync(out, { recursive: true });
  const written = [];
  /** The ids on each written page, to check the landing page's links into the guide. */
  const ids = new Map();
  for (const page of pages) {
    const tree = unified()
      .use(remarkParse)
      .use(remarkGfm)
      .use(remarkRehype, { allowDangerousHtml: true })
      .use(rehypeRaw)
      .use(rehypeSanitize, SCHEMA)
      .use(rewriteLinks(root, page))
      .use(rehypeSlug);
    const hast = tree.runSync(tree.parse(readFileSync(path.join(dir, page), 'utf8')));
    let title = page;
    walk(hast, (n) => {
      if (title === page && n.type === 'element' && n.tagName === 'h1') title = textOf(n);
    });
    const at = order.findIndex((p) => p.file === page);
    const html = renderPage({
      title,
      body: unified().use(rehypeStringify).stringify(hast),
      nav: renderNav(groups, page),
      previous: at > 0 ? order[at - 1] : null,
      next: at >= 0 && at < order.length - 1 ? order[at + 1] : null,
      chrome,
    });
    writeFileSync(path.join(out, htmlName(page)), html);
    written.push(htmlName(page));
    ids.set(htmlName(page), new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1])));
  }
  for (const [, target] of landing.matchAll(/\bhref="docs\/([^"]*)"/g)) {
    const [file, anchor] = target.split('#');
    const name = file || 'index.html';
    if (!ids.has(name)) throw new Error(`${LANDING} links to docs/${target}, which the guide doesn't have`);
    if (anchor && !ids.get(name).has(anchor)) throw new Error(`${LANDING} links to docs/${target}: no #${anchor} on that page`);
  }
  return written;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const check = process.argv[2] === '--check';
  const out = check ? mkdtempSync(path.join(tmpdir(), 'galeo-guide-')) : process.argv[2];
  if (!out) {
    console.error('usage: build-guide.mjs <folder> | --check');
    process.exit(2);
  }
  try {
    const written = buildGuide(root, path.resolve(out));
    console.log(check ? `Guide OK: ${written.length} pages build` : `Guide: ${written.length} pages in ${out}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    if (check) rmSync(out, { recursive: true, force: true });
  }
}
