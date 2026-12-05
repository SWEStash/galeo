// Builds the user guide (docs/guide/*.md) as the website's /docs/ pages (ADR-044): each page rendered as GitHub
// renders it, its links rewritten for the site, in the site's frame with a sidebar taken from the guide's README.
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

function renderPage({ title, body, nav, previous, next }) {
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
  <header class="guide-header">
    <a class="home" href="../"><img src="../galeo.svg" alt="" width="28" height="28"> galeo</a>
    <a href="index.html">User guide</a>
  </header>
  <div class="guide-layout">
    ${nav}
    <main id="main">
      <article>
${body}
      </article>
      ${pager}
    </main>
  </div>
  <footer>
    <nav aria-label="Project links">
      <a href="${REPO}/releases">Releases</a>
      <a href="index.html">User guide</a>
      <a href="${REPO}/blob/main/docs/ARCHITECTURE.md">Architecture</a>
      <a href="${REPO}/issues">Issues</a>
      <a href="${REPO}/blob/main/LICENSE">MIT licence</a>
    </nav>
  </footer>
</body>
</html>
`;
}

/** Builds every page of the guide under `root` into `out`; returns the files written, by served name. */
export function buildGuide(root, out) {
  const dir = path.join(root, GUIDE);
  const pages = readdirSync(dir).filter((f) => f.endsWith('.md')).sort();
  const groups = readNav(readFileSync(path.join(dir, 'README.md'), 'utf8'));
  const order = groups.flatMap((g) => g.pages);
  const listed = new Set(order.map((p) => p.file));
  const missing = pages.filter((p) => p !== 'README.md' && !listed.has(p));
  if (missing.length) throw new Error(`${GUIDE}/README.md doesn't list ${missing.join(', ')}`);
  const unknown = order.filter((p) => !pages.includes(p.file)).map((p) => p.file);
  if (unknown.length) throw new Error(`${GUIDE}/README.md lists pages that don't exist: ${unknown.join(', ')}`);

  mkdirSync(out, { recursive: true });
  const written = [];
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
    });
    writeFileSync(path.join(out, htmlName(page)), html);
    written.push(htmlName(page));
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
