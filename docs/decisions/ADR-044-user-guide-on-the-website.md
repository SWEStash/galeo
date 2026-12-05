# ADR-044 — The user guide on the website, built by an own script

- Status: Accepted (2026-12-05, owner)
- Date: 2026-12-05
- Deciders: project owner
- Builds on: [ADR-029](ADR-029-apt-repository-on-github-pages.md) (the Pages site and its workflow),
  [ADR-037](ADR-037-live-demo-on-the-website.md) (the site's CSP, a part built in the Pages workflow)
- Issues: [#137](https://github.com/SWEStash/galeo/issues/137)

## Context

The user guide is `docs/guide/`, a Markdown page per task, which GitHub renders. The website
(`https://swestash.github.io/galeo/`) is hand-written HTML in `site/` and links to the guide on GitHub, so a reader
leaves the site, loses its navigation and gets GitHub's page around the text. #137 asks for the guide on the site,
under `/docs/`, with a sidebar and the site's styles.

The guide needs a Markdown renderer, a page layout and a list of pages. galeo already depends on the unified
packages that render GitHub-style Markdown (`remark-parse`, `remark-gfm`, `remark-rehype`, `rehype-raw`,
`rehype-sanitize`, `rehype-slug`, `rehype-stringify`); `scripts/check-docs.mjs` already uses them on the docs.

## Decision

1. **One source.** `docs/guide/*.md` stays the guide, readable on GitHub as it is. Nothing under `site/` is
   generated or committed for it.
2. **An own script**, `scripts/build-guide.mjs`, renders each page with the unified packages above, as GitHub
   renders it: GFM, raw HTML parsed and then sanitized to GitHub's allow-list plus `picture` and `source`, and
   GitHub's heading anchors. It writes `<page>.html` into the folder it is given; `README.md` becomes
   `index.html`.
3. **Links are rewritten** to work on the site: a link to another guide page goes to its `.html`, a screenshot
   under `site/screenshots/` to the site's own copy, and any other repository path to its page on GitHub
   (`main`). A link the script can't place fails the build.
4. **The layout is the site's.** Each page has the site's header and footer, `style.css` with a short docs
   section added, the site's light and dark themes, and a sidebar. The sidebar is the guide's `README.md` list,
   in its order and groups, so adding a page means adding it there; a guide page missing from it fails the build.
   No script runs on the pages.
5. **Security.** Each page carries the site's CSP (`default-src 'none'`, images and styles from the site only, no
   script). The source is the repository's own, and the sanitizer still drops anything outside the allow-list.
6. **Built in the Pages workflow.** The assemble job runs the script into the copy of `site/` it deploys, under
   `docs/`, from `main` (the guide describes `main`; a release's notes link to the guide as it is when they are
   read). The workflow also runs when `docs/guide/**` or the script changes. CI's docs check runs the script into a
   temporary folder, so a broken link or a missing sidebar entry fails the pull request.
7. **No search at first.** The sidebar lists every page, and each page is short. A small client-side index can
   come later, in its own decision.

## Options considered

| Option | Pros | Cons | Verdict |
|---|---|---|---|
| **An own script on galeo's unified packages** | No new dependency; renders as GitHub does, with the sanitizer galeo trusts; the site keeps one look | About 150 lines to own; no search | **Chosen** (owner, 2026-12-05) |
| VitePress | Search, sidebar and previous/next built in | A new dependency tree; its own theme beside the hand-written landing page | Rejected |
| Astro Starlight | Search, sidebar and translations built in | A larger new dependency tree (Astro); a second styling system to keep in line | Rejected |
| Link to GitHub, as now | Nothing to build | Readers leave the site; no navigation across pages | Rejected |

## Consequences

- The guide stays plain Markdown: GitHub and the site show the same text, and `check-docs` keeps checking it.
- A raw HTML element beyond the allow-list in a guide page disappears from the site: the build's sanitizer is the
  one place to widen.
- Every Pages deploy builds the guide, which adds seconds to it.
- The site's pages and the guide link to each other: the landing page and README point at `/docs/`.
- Revisit if readers ask for search, or if the guide outgrows one sidebar.
