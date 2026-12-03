# galeo — Document styling contract

- **Status**: First version (2026-09-27), built with the document view; custom CSS loads since 2026-09-29
- **Related**: [UX](ux.md) §6 · [ADR-006](../decisions/ADR-006-renderer-ui-framework.md) ·
  [ADR-032](../decisions/ADR-032-design-tokens-v2.md) · [Threat model](../security/threat-model.md) SR-17

Documents render inside a shadow root, isolated from the app's own styles. They inherit a small
set of CSS custom properties from the app, and those properties, plus the classes below, are the
stable surface a `custom.css` can rely on. Anything else in the markup may change between
releases.

"Stable" means renamed only with notice (ADR-032): a property or class listed here may be renamed or
removed in a minor release, and the release notes and this page then name the old name and its
replacement. The app's own interface has internal tokens too (`--galeo-space-*`, `--galeo-text-*`,
`--galeo-chrome-*` and others). A document can see them, since they inherit, but they are not listed
here and may change in any release.

## Where custom CSS applies

- `custom.css` in the config folder applies to every profile; `profiles/<id>/custom.css` to one
  profile, after the global file. "Open CSS" in the Settings tab creates either and opens it in
  your editor; saving applies it to every open document at once.
- It styles documents only: the tab bar, status bar and other app chrome keep their own styles.
- `@import` is ignored, and the page's policy refuses remote files, so custom CSS can't load
  anything from the network (use `data:` URLs for small images). A file over 1 MiB, or not UTF-8,
  is left as it is: the last good CSS stays and a notice names the file.

## Tokens

Defined on `:root`; the dark values apply when the root element has `data-scheme="dark"`.

| Token | Default (light / dark) | Use |
|---|---|---|
| `--galeo-font-prose` | Inter | Body text |
| `--galeo-font-serif` | Source Serif 4 | Optional serif prose font |
| `--galeo-font-code` | JetBrains Mono | Code, source and log views |
| `--galeo-font-ui` | Inter | App chrome |
| `--galeo-font-size` | `17px` | Body text size |
| `--galeo-line-height` | `1.6` | Body line height |
| `--galeo-measure` | `72ch` | Reading column width (`none` at full width); a tab with its own width sets it on its panel |
| `--galeo-code-size` | `0.9em` | Code size relative to the text around it |
| `--galeo-space-block` | `1em` | Space after paragraphs, lists, tables and code blocks |
| `--galeo-radius` | `6px` | Code block corners |
| `--galeo-color-bg` | `#ffffff` / `#0d1117` | Page background |
| `--galeo-color-fg` | `#1f2328` / `#e6edf3` | Text |
| `--galeo-color-muted` | `#59636e` / `#9198a1` | Quotes, captions, placeholders; log timestamps and debug lines; the JSON tree's `{3 keys}` / `[2 items]` previews |
| `--galeo-color-border` | `#d1d9e0` / `#3d444d` | Rules, table borders |
| `--galeo-color-link` | `#0969da` / `#4493f8` | Links |
| `--galeo-color-code-bg` | `#f6f8fa` / `#161b22` | Code block and inline code background |
| `--galeo-color-focus` | `#218bff` / `#2d65b9` | Focus ring (1 px) |
| `--galeo-color-mark` | yellow, 45% | Find matches |
| `--galeo-color-mark-current` | orange | The current find match |
| `--galeo-color-log-error` | `#d1242f` / `#f85149` | Log error badges, level words and line tint (9 %) |
| `--galeo-color-log-warn` | `#9a6700` / `#d29922` | Log warning badges, level words and line tint (6 %) |
| `--galeo-color-log-info` | `#0969da` / `#4493f8` | Log info badges and level words |
| `--galeo-color-callout-note` | `#0969da` / `#4493f8` | Note callouts (`> [!NOTE]`): border, icon and title |
| `--galeo-color-callout-tip` | `#1a7f37` / `#3fb950` | Tip callouts (`> [!TIP]`): border, icon and title |
| `--galeo-color-callout-important` | `#8250df` / `#ab7df8` | Important callouts (`> [!IMPORTANT]`): border, icon and title |
| `--galeo-color-callout-warning` | `#9a6700` / `#d29922` | Warning callouts (`> [!WARNING]`): border, icon and title |
| `--galeo-color-callout-caution` | `#d1242f` / `#f85149` | Caution callouts (`> [!CAUTION]`): border, icon and title |
| `--galeo-color-link-missing` | `#d1242f` / `#f85149` | The wavy underline of a link to a file that doesn't exist |
| `--galeo-color-changed` | `#9a6700` / `#d29922` | Change marks: the bar and line beside what changed since the reader last looked, and (8 %) its tint |
| `--galeo-color-diff-added` | `#1a7f37` / `#3fb950` | A rendered diff's added lines: the `+` mark, and (12 %) the line's tint |
| `--galeo-color-diff-removed` | `#cf222e` / `#f85149` | A rendered diff's removed lines: the `−` mark, and (12 %) the line's tint |
| `--galeo-syntax-keyword` | `#cf222e` / `#ff7b72` | Source highlighting: keywords |
| `--galeo-syntax-string` | `#0a3069` / `#a5d6ff` | Strings, also in the JSON tree |
| `--galeo-syntax-constant` | `#0550ae` / `#79c0ff` | Numbers, booleans, null, property names (JSON keys), also in the JSON tree; the keys of `key=value` pairs and JSON lines in logs |
| `--galeo-syntax-comment` | `#59636e` / `#9198a1` | Comments |
| `--galeo-syntax-function` | `#6639ba` / `#d2a8ff` | Function names |
| `--galeo-syntax-type` | `#116329` / `#7ee787` | Types, classes, tags, keys being defined (YAML keys) |
| `--galeo-syntax-variable` | `#953800` / `#ffa657` | Variables being defined, `self`/`this` |
| `--galeo-syntax-invalid` | `#82071e` / `#ffa198` | Invalid syntax, deleted lines in a diff |

The fonts ship with the app (no web fonts), each with a system fallback.

## Classes and attributes

| Selector | What it is |
|---|---|
| `.galeo-document` | The document's reading column (inside the shadow root) |
| `:host([data-scheme='dark'])` | The document while the app is dark; code highlighting switches on it |
| `.galeo-frontmatter` | The collapsible frontmatter block: a `dl` of its fields when it is only `key: value` lines (open), else its highlighted source (collapsed) |
| `.galeo-changed`, `.galeo-removed-before`, `.galeo-removed-after` | Change marks (ADR-030), on a rendered block or a source line (`.cm-line`): changed, or text removed before / after it; `.galeo-changed-gutter` on a marked line's number |
| `.galeo-link-missing` | A link whose local file doesn't exist (`aria-description="file not found"`) |
| `.galeo-callout` | A GitHub-style callout: the `blockquote`, with `.galeo-callout-note`, `-tip`, `-important`, `-warning` or `-caution`; its first child is the `.galeo-callout-title` paragraph |
| `.galeo-remote-image` | Placeholder for a blocked remote image (`data-host`, `data-url`) |
| `.galeo-text-reader` | The `.txt` reader view (paragraphs keep their line breaks) |
| `.galeo-diff` | A rendered diff (ADR-039): `.galeo-diff-row` per line, with `.galeo-diff-added`, `-removed`, `-context`, `-hunk`, `-file`, `-commit`, `-message`, `-meta`, `-note` or `-other`; its cells `.galeo-diff-number`, `.galeo-diff-mark` and `.galeo-diff-text` |
| `.galeo-image` | A document image that opens in the viewer (larger than an icon), with its `.galeo-image-expand` button |
| `.galeo-diagram` | A Mermaid diagram's block (`data-state`: `pending`, `rendered`, `error`); the SVG is in a shadow root of its own |

Code blocks are highlighted with the `github-light` and `github-dark` themes, emitted as
`--shiki-light` / `--shiki-dark` variables on each token. The few theme colours that read below
4.5:1 on a code block are replaced by GitHub's current, darker (or, in dark, lighter) shades.

Diagrams draw at Mermaid's natural size, where labels are about the body text's size, and are
never enlarged. A diagram wider than the column shrinks to fit, down to 75 %; past that it keeps
that size and its block scrolls sideways (and takes keyboard focus, so arrow keys scroll it).
In dark mode, a diagram whose source sets its own colours (`style`, `classDef` or `linkStyle` with
a fill, colour or stroke) is drawn with the light theme on a white panel
(`.galeo-diagram[data-panel='light']`), as its author chose those colours for a light page; the
viewer keeps the panel.
