# galeo — Dependencies

- **Status**: Vetted 2026-09-25, before any code was written; trimmed the same day (owner review:
  own small modules instead of packages we'd barely use)
- **Related**: [ARCHITECTURE](ARCHITECTURE.md) · [ADR-003](decisions/ADR-003-rendering-pipeline-and-format-registry.md) ·
  [ADR-006](decisions/ADR-006-renderer-ui-framework.md) · [ADR-008](decisions/ADR-008-packaging-and-distribution.md) ·
  [Threat model](security/threat-model.md) SR-10

Every dependency must earn its place. This file records what was adopted, why, and what was
rejected, so later additions follow the same bar.

## Policy

1. **Need first.** Built-in platform or Node APIs and a few lines of our own code beat a package
   (see "Own modules and built-ins"). **A dependency must give substantial value *and* be used
   for more than a sliver of its surface.** If we'd use a small part of a small package, we write
   a self-owned module instead, with tests.
2. **Verify it's the real package.** The exact name exists on npm, its repository link points to
   the expected project, and it has long-standing adoption. Any name suggested by a person or an
   AI is unverified until checked.
3. **Health.** Released or committed within about 12 months, a responsive tracker, and adoption
   that signals community trust.
4. **Licence.** Runtime dependencies must be permissive and MIT-compatible (MIT, ISC, BSD,
   Apache-2.0; OFL for fonts). Copyleft (GPL, LGPL) is not allowed at runtime. MPL-2.0 is allowed
   only as a dev dependency. **Named exceptions** (owner, one package and one licence each, shipped
   unmodified, enforced by `scripts/lib/licences.mjs`): `elkjs` under EPL-2.0 (alone or as one option of an either-or), Mermaid 12's layout
   engine (2026-10-06); About tells where its source is, as EPL-2.0 asks.
5. **Weight.** Anything heavy loads lazily in the renderer (ADR-003). Packages with native
   modules are avoided, since they need rebuilding for Electron.
6. **Hygiene** (SR-10): commit `package-lock.json`; CI uses `npm ci`; install scripts are
   disabled except on an allowlist (`.npmrc` sets `ignore-scripts=true`; `npm run setup` runs the
   allowlisted steps: Electron's binary download and the git hooks); npm audit/OSV scanning fails
   on high severity; exact versions for security-sensitive renderers (Mermaid, KaTeX, DOMPurify,
   sanitizer); Dependabot (`.github/dependabot.yml`) groups updates, with a cooldown for
   non-security ones; Electron security releases follow SR-09.
7. **Wrap at the seams.** Third-party APIs sit behind our own modules (ports in `core/`, the
   format registry, the render pipeline), so any one of them can be replaced (ADR-007).

## Adopted

Registry data as of 2026-09-25: latest version, licence, last publish, weekly downloads.

### Runtime: shell and main process

| Package | Version | Licence | Last publish | Weekly dl | Role / notes |
|---|---|---|---|---|---|
| `electron` | 45.8.3 | MIT | 2026-12-30 | 6.9 M | Shell (ADR-001). Chromium 156, Node 24 |
| `zod` | 4.6.x | MIT | 2026-09-25 | 274 M | Runtime schemas for IPC, settings and sessions (SR-11, SR-17). Main only: the preload and renderer import its inferred types, never its code |
| unified pipeline (`remark-parse`, `remark-gfm`, `remark-rehype`, `rehype-raw`, `rehype-sanitize`, …) | see the renderer pipeline table | MIT | — | — | Link and image extraction in main for capability checks (ADR-004): the **same** parse and sanitizer as the renderer, up to sanitizing, shared from `src/shared/markdown/`, so main's link set is the page's link set (a fuzz test compares them). This replaced the planned separate `mdast-util-from-markdown` extractor (2026-09-27), which would have needed its own raw-HTML handling |

### Runtime: renderer, chrome UI

| Package | Version | Licence | Last publish | Weekly dl | Role / notes |
|---|---|---|---|---|---|
| `react`, `react-dom` | 19.3.x | MIT | 2026-09-23 | 169 M | Chrome UI (ADR-006) |
| `react-aria-components` | 1.23.x | Apache-2.0 | 2026-12-02 | 4.2 M | Accessible tabs, drag and drop, combobox, dialogs, menus (Adobe). Apache-2.0 NOTICE shipped in the about/licences view |

### Runtime: renderer, rendering pipeline (worker, ADR-003)

| Package | Version | Licence | Last publish | Weekly dl | Role / notes |
|---|---|---|---|---|---|
| `unified` | 11.0.x | MIT | 2024-06-19 | 53 M | Pipeline core. Stable and mature (unified collective), not stale |
| `remark-parse`, `remark-gfm`, `remark-frontmatter`, `remark-math`, `remark-rehype` | 11 / 4 / 5 / 6 / 11 | MIT | 2023–2025 | 5–49 M | Markdown → mdast → hast. The usual Astro/MDX set |
| `remark-mdx` | 3.1.x | MIT | 2025-08-29 | 12 M | v0.2: MDX parse only (never evaluated) |
| `rehype-raw`, `rehype-sanitize`, `rehype-slug`, `rehype-stringify` | 7 / 6 / 6 / 10 | MIT | 2023–2024 | 4–17 M | Raw HTML → allowlist sanitize (SR-02) → slugs → HTML string |
| `shiki`, `@shikijs/rehype` | 4.8.x | MIT | 2026-12-22 | 21 M / 680 k | Code highlighting with the GitHub themes; grammars loaded per document |
| `katex`, `rehype-katex` | 0.19.x / 7.0.x | MIT | 2026-12-27 / 2024-08-19 | 24 M / 6.8 M | Math (`trust: false`, limits; SR-03). **Exact version pin**; `rehype-katex`, Mermaid and `micromark-extension-math` ask for `^0.16`, so `overrides` in `package.json` give them the pinned `katex` (without them, math ran on a nested 0.16 copy, under a KaTeX advisory fixed in 0.18.2, and only the stylesheet followed the pin) |
| `mermaid` | 12.4.1 | MIT | 2026-12-01 | 15 M | Diagrams, lazy on the UI thread, `securityLevel: 'strict'` (SR-03). Heavy (split into chunks); **exact version pin**. On 12.x since 2026-10-06 (owner): ELK layout (12's default; brings `elkjs`, EPL-2.0, allowed by name under "Licence"; 12.3.0 with elkjs 0.12 was reverted on 2026-11-07: its layout froze the page past the pathological budget; 12.4.0 with elkjs 0.12.2 stays within it, though about a fifth slower than 12.2.0 (measured 2026-12-01)), `look: 'classic'` |
| `dompurify` | 3.5.2 | MPL-2.0 OR Apache-2.0 (Apache chosen) | 2026-12-20 | 59 M | Sanitizes Mermaid SVG output before insertion. Already a Mermaid dependency. **Exact version pin** |

### Runtime: source views (CodeMirror 6, ADR-003)

| Package | Version | Licence | Last publish | Weekly dl | Role / notes |
|---|---|---|---|---|---|
| `@codemirror/state`, `@codemirror/view`, `@codemirror/search`, `@codemirror/language`, `@codemirror/commands` | 6.x | MIT | 2026-08/09 | 8–13 M | Individual packages rather than the `codemirror` meta package, to control bundle contents |
| `@codemirror/lang-markdown`, `@codemirror/legacy-modes` | 6.5.x | MIT | 2026 | 3–5 M | Markdown source highlighting. `legacy-modes` comes with `@codemirror/language-data`; the log view colours its lines with its own scanner, not a stream mode (v0.4: it has no log mode, and a stream mode parses from the top of the file) |
| `@codemirror/language-data` | 6.5.2 | MIT | 2026-04-13 | 3 M | v0.3: the table of languages by file name, each grammar loaded with the first file that needs it (YAML, TOML, JSON, source code). **Exact version pin.** It brings 17 `@codemirror/lang-*` packages, `@codemirror/legacy-modes` and 10 `@lezer/*` grammars: all MIT, all published by the CodeMirror maintainers (marijn, adrianheine), checked 2026-10-15. `check:bundle` keeps `@lezer/*` off the start path like `@codemirror/*` (installed 2026-10-15; listed since v0.1) |
| `@lezer/highlight` | 1.2.x | MIT | 2026-09-24 | 15 M | Highlight `tags` for the source view's own highlight style (colours from the `--galeo-*` tokens). Already a dependency of every `@codemirror/language*` package, same maintainer; declared directly because our code imports it (added 2026-09-27, owner) |
| `@codemirror/merge` | 6.13.x | MIT | 2026-11-25 | 2.3 M | v0.2: the read-only diff behind "Show diff" when a file changes on disk while it has unsaved edits (ADR-013). Same maintainer as the other `@codemirror/*` packages; its dependencies are packages we already ship. Lazy, loaded with the first diff (added 2026-10-08, owner) |
| `@replit/codemirror-vim` | 6.4.0 | MIT | 2026-11-04 | 272 k | v0.10 (#51): Vim keys in edit mode, a setting off by default. A Vim emulator (modes, motions, registers, `:` commands) is far too much to own; its one dependency, `@replit/codemirror-vim-core`, is from the same repository and maintainers, and its peers are our `@codemirror/*` packages. No HTML sinks, `eval` or network; `"+p` is routed through galeo, since the page can't read the clipboard. Lazy, loaded while the setting is on (added 2026-11-16, owner) |
| Chromium's English (US) Hunspell dictionary, `en-US-10-2.bdic` (data, vendored in `assets/dictionaries/en-US/`) | `chromium/deps/hunspell_dictionaries` at `00f6e69c` (2026-10-25), SHA-256 `b0d80e6b…1f13` | SCOWL (permissive) and others, see its README | 2026-10-25 | n/a | v0.10 (#52): spell check in edit mode with no download. 452 KB, in the Linux packages only (macOS and Windows use the system's checker); galeo copies it into the session's `Dictionaries` folder before start. Its name carries Chromium's dictionary format version: an Electron update that moves it on needs the matching file (the spell-check e2e fails without it) (added 2026-11-16, owner) |

### Runtime: fonts (vendored, offline)

Font files are **copied into the repo** (`assets/fonts/`, with their OFL-1.1 licence texts), not
installed as npm packages. They are plain assets with no code and change rarely.

| Font | Licence | Role |
|---|---|---|
| Inter (variable) | OFL-1.1 | Default UI and prose sans |
| Source Serif 4 (variable) | OFL-1.1 | Optional serif for prose |
| JetBrains Mono (variable) | OFL-1.1 | Code, source and log views |

### Development and build

| Package | Version | Licence | Last publish | Role / notes |
|---|---|---|---|---|
| `typescript` | 7.1.x | Apache-2.0 | 2026-12-17 | Type checking only (`tsc -b` over per-folder project references; it emits nothing but declarations into the ignored `out/tsc/`), native compiler. Fallback: 6.0.3 if a tool needs the JS compiler API (TS 7 does not ship it) |
| `@types/node` | 24.x | MIT | 2026-09 | Node API types for `main`/`preload`, pinned to the Node 24 major. Electron depends on it transitively; listed explicitly so the typecheck doesn't rest on a transitive package (added 2026-09-26) |
| `@types/react`, `@types/react-dom` | 19.3.x | MIT | 2026-09 | React types (React ships none) for the renderer typecheck (added 2026-09-26) |
| `vite` | 8.4.x | MIT | 2026-12-24 | Builds all four bundles: main and preload (library/SSR builds), renderer, worker (ADR-008). A small own dev script (`scripts/dev.mjs`) restarts Electron when main or preload rebuild |
| `@vitejs/plugin-react` | 6.4.x | MIT | 2026-12-22 | JSX + fast refresh for Vite 8 (1 dependency; its Babel/compiler peers are optional and not used) |
| `electron-builder` | 26.18.x | MIT | 2026-09-26 | Packaging: `.deb` (official) + AppImage (secondary), and unsigned macOS `.dmg`/`.zip` and Windows NSIS installer and portable previews. **Verified**: its configuration schema has `electronFuses` (fuses at package time, SR-08), and its v26 `.deb` post-install installs an AppArmor `userns` profile on Ubuntu 24.04+. Its `tar` is forced to 8.2.1 by `overrides` in `package.json` (2026-12-30): high advisories affect every `tar` up to 8.2.0, and electron-builder and node-gyp still ask for `^7.5.7`. galeo's packaging calls only tar 8-compatible code (`app-builder-lib` extracts a `.tar.*` Electron archive with `extract({ file })`); node-gyp's streaming extract, which tar 8 breaks, never runs (`npmRebuild: false`, no native modules). Drop the override once electron-builder takes `tar` 8 |
| `@electron/fuses` | 2.1.x | MIT | 2026-06-29 | Reading fuses back from the packaged binary in CI (SR-08) |
| `happy-dom` | 21.0.x | MIT | 2026-09 | DOM environment for the `renderer` vitest project. Lighter and faster than jsdom; renderer tests are unit-level, so its missing layout APIs don't matter (added 2026-09-26) |
| `vitest` | 5.1.x | MIT | 2026-11-02 | Unit and renderer tests (Node ≥ 22.12; the project pins Node 24) |
| `@playwright/test` | 1.66.x | Apache-2.0 | 2026-12-17 | End-to-end tests via Playwright's Electron support (`_electron`, which Playwright labels experimental) |
| `@axe-core/playwright` | 4.14.x | MPL-2.0 (dev only) | 2026-09-02 | Accessibility checks in end-to-end tests |
| `husky`, `@commitlint/cli`, `@commitlint/config-conventional` | 9.1 / 21.3 / 21.3 | MIT | 2026-11 | Commit hooks + Conventional Commits |

### CI: GitHub Actions

Only GitHub's own Actions, each pinned by commit SHA (SR-10) and updated weekly by Dependabot.

| Action | Version | Used in | Role |
|---|---|---|---|
| `actions/checkout` | 7.0.1 | CI, PR title, platforms, release, Pages | Check out the commit, without persisting credentials |
| `actions/setup-node` | 7.2.0 | CI, PR title, platforms, release | Node from `.nvmrc` (CI caches npm; the release build doesn't) |
| `actions/upload-artifact` | 7.0.2 | CI, platforms, release, Pages | Performance results and failure reports; the release packages for the next jobs; the unsigned site and apt repository for the signing job |
| `actions/download-artifact` | 8.0.2 | Platforms, release, Pages | Hands the built packages to the attest and release jobs, which hold the signing and write permissions (ADR-017, added 2026-10-14); hands the unsigned apt repository to the job that alone holds its signing key (ADR-029) |
| `actions/attest-build-provenance` | 4.2.2 | Release | GitHub artifact attestations for every release package, the macOS and Windows previews included (SR-10, ADR-017, added 2026-10-14) |
| `actions/upload-pages-artifact` | 5.0.1 | Pages | Packs `site/` and the signed apt repository for GitHub Pages (added 2026-11-03) |
| `actions/deploy-pages` | 5.0.1 | Pages | Publishes it, from a job that alone holds the Pages write permission (added 2026-11-03) |

## Own modules and built-ins

Self-owned modules live under `src/core/`, `src/shared/` and `src/main/adapters/` (the build checks under `scripts/`), with unit tests (they replace packages,
so they carry the tests those packages would have had).

| Need | Own module / built-in | Replaces | Approx. size |
|---|---|---|---|
| Watching open files | `FileWatcher` adapter: one `fs.watch` per **parent directory**, shared by its files and filtered by name, so it survives temp-file + rename saves; Core's coalescing watcher on top (quiet window, rate cap, `stat` polling where a folder can't be watched) | `chokidar` | ~200 lines |
| Quick-open folder walk | Bounded walker on `fs.opendir` (count, depth, time; no symlink escape; loop detection; excludes) | `fdir` | ~80 lines |
| Fuzzy matching (quick open, palette) | Subsequence matcher with path-aware scoring (basename, word-boundary and contiguity bonuses), behind a `Matcher` interface | `@leeoniya/ufuzzy` | ~120 lines |
| Encoding detection | UTF-8 strict → BOM (UTF-16/32) → Windows-1252 fallback with a banner and "Reopen with encoding…"; decode with `TextDecoder` | `chardet` | ~40 lines |
| Frontmatter display | Shown as a collapsible, syntax-highlighted YAML block (never parsed) | `yaml` | 0 |
| Dev orchestration | `scripts/dev.mjs`: Vite watch builds + Electron restart on main/preload change; renderer hot reload via Vite's dev server | `electron-vite` | ~60 lines |
| Import-boundary check (ADR-007) | `scripts/check-boundaries.mjs` scanning `import` specifiers per folder, plus value-import reachability of `zod` from the preload and renderer | `dependency-cruiser` (18 deps; needs the TS JS API, which TS 7 lacks) | ~130 lines |
| Unused-export check | `scripts/check-exports.mjs`: `import`/`export` statements in `src/`, `tests/`, `scripts/` and `build/` (scanning shared with the boundary check in `scripts/lib/source-scan.mjs`); unused locals come from the compiler | `knip`, `ts-prune` (need the TS JS API, which TS 7 lacks) | ~110 lines |
| apt repository (ADR-029) | `scripts/apt-repo.sh`: builds one suite with `apt-ftparchive`, signs it with `gpg`, checks it with a rootless `apt-get`; all three ship with Ubuntu and the CI runner | `reprepro`, `aptly`, hosted package services | ~100 lines |
| dnf repository (ADR-036) | `scripts/dnf-repo.sh`: signs the `.rpm` files with `rpmsign` and checks them with `rpmkeys`, builds the repository with `createrepo_c`, signs `repomd.xml` with `gpg`, and checks it by installing galeo with `dnf` in a `fedora` container pinned by digest. `rpm` and `createrepo-c` come from Ubuntu's archive on the CI runners, installed by the jobs that need them (electron-builder's `rpm` target needs `rpmbuild`); the `.rpm` itself is built by electron-builder through its `fpm` bundle, which it downloads at a pinned version and SHA-256 | `createrepo` hosting services, Fedora COPR, `fpm` installed separately | ~130 lines |
| Docs reference check | `scripts/check-docs.mjs`: relative links and `#anchors` (slugs from `rehype-slug`, on the `remark-parse` and `remark-gfm` already used for rendering), ADR and SR ids, repository paths in code spans; never fetches web links | `remark-validate-links` | ~120 lines |
| Dependency list check | `scripts/check-dependencies.mjs`: every package in `package.json` (and a transitive one listed here, from `package-lock.json`) and every Action pinned in the workflows is listed in this file, at the version in use | — | ~100 lines |
| A file's last commit (ADR-040) | The system's `git`, **optional**: found on `PATH`, run read-only (`git show HEAD:./<name>`, SR-19); without it there is no comparison with the last commit | `isomorphic-git`, reading `.git` ourselves | ~80 lines |
| Decoding text | `TextDecoder` (WHATWG encodings) | — | — |
| Binary detection | Own sniff (NUL bytes / invalid UTF-8 ratio in the first 8 KB) | — | — |
| Atomic writes, fsync, modes | `node:fs` | — | — |
| Single instance, menus and accelerators, protocol, request blocking, permissions | Electron APIs | — | — |
| Rendered-view find | CSS Custom Highlight API + DOM `TreeWalker` (ADR-003) | — | — |
| Registry mirror store | `useSyncExternalStore` (ADR-006) | — | — |
| Debounce, LRU for warm tabs | Own few-line utilities | — | — |

## Rejected

| Package | Reason |
|---|---|
| `jschardet` | **LGPL-2.1+**, copyleft at runtime |
| `fzf` (fzf-for-js) | Last release 2023-04, stale |
| `@leeoniya/ufuzzy` | Healthy but single-maintainer, and we'd use a small part. Own matcher instead |
| `chokidar`, `fdir`, `chardet`, `yaml`, `@fontsource-variable/*` | Well adopted, but we'd use a sliver of each. Replaced by own modules, built-ins or vendored assets (see above) |
| `fuse.js` | Healthy (Apache-2.0), but slower on large path lists; our matcher is small enough to own |
| `@parcel/watcher` | Native module (rebuild per Electron version, larger supply-chain surface); per-file watching doesn't need its recursive performance |
| `valibot` | Healthy and smaller than zod, but schemas run only in main and preload, where size doesn't matter. zod has broader familiarity |
| `codemirror` (meta package) | Pulls basic-setup extras; individual `@codemirror/*` packages give explicit control |
| Monaco, markdown-it, marked, highlight.js, Prism | See ADR-003 |
| Svelte, Solid, Lit | See ADR-006 |
| Electron Forge | See ADR-008. Its `plugin-vite` is on 7.11.x (2026-07) |
| `electron-vite` | Lags Vite (5.x supports Vite ≤ 7; 6.0 in beta since 2026-04 with open Vite 8 bugs, alex8088/electron-vite#894, #906, #925). Plain Vite 8 + own dev script instead |
| `dependency-cruiser` | See "Own modules and built-ins" |

## Licence notices to ship

`build/licences.ts` gathers them at build time from `package-lock.json` (every runtime package's
licence, licence and notice files) for the About dialog (palette: "About galeo"), and fails the
build on a runtime licence that isn't permissive; `verify:package` checks they are packaged. The
about/licences view and the packages must include:
- the MIT/ISC/BSD notices of runtime dependencies (generated at build time);
- the **Apache-2.0** NOTICE files (`react-aria-components` and its `@react-aria/*` and
  `@internationalized/*` dependencies, `dompurify` under its Apache option);
- the **OFL-1.1** texts for the vendored fonts;
- the terms of the vendored spell-check dictionary (`assets/dictionaries/en-US/README_en_US.txt`:
  SCOWL, Ispell's BSD affix file, WordNet, public-domain word lists);
- Chromium's licences, which Electron ships (`LICENSES.chromium.html`).

## Watch list and revisit triggers

- **semantic-release** (vetted 2026-09-25, removed 2026-09-29): it always installs
  `@semantic-release/npm`, which bundles `npm` and its `undici`. That `undici` had a high-severity
  advisory with no fixed npm 11 release, and a bundled copy can't be overridden, so the audit gate
  failed. Nothing ran it yet. The release workflow uses no release tool: a tag starts it, and the
  maintainer writes the notes ([ADR-017](decisions/ADR-017-release-workflow-with-attestations.md)).
- **TypeScript 7** friction with any tool: fall back to 6.0.3 for that tool.
- **Maintainer health**: any adopted package with no release for over 12 months is re-vetted;
  small ones are replaced by own modules.
- Run this vetting again for every new runtime dependency, and record the result here.
