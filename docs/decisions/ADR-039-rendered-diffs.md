# ADR-039 — A rendered view for diffs and patches

- Status: Accepted (2026-12-02)
- Date: 2026-12-02
- Deciders: project owner
- Builds on: [ADR-018](ADR-018-rich-views-and-the-format-descriptor.md) (format descriptor, views drawn
  by the page, limits), [ADR-006](ADR-006-renderer-ui-framework.md) (the document drawn as plain DOM in its shadow root).
- Amends: the [threat model](../security/threat-model.md) (a new parser of hostile input, T1).

## Context

`.diff` and `.patch` files open today as source code with diff colouring (`code`, the `diff`
grammar). That reads well for a short change. A long patch, or `git format-patch` output with
several commits, is hard to read: nothing groups lines by file or by hunk, and you count line
numbers from the `@@` header by hand. Agents hand people patches to review, so readers meet them
often (#124).

ADR-018 gives formats a way in: a format names who draws its rendered view, and the page draws the
JSON tree and the CSV table itself. Both views draw only the rows in view, so large files open and
scroll like small ones.

## Decision

1. **A `diff` format** for `.diff` and `.patch`, out of `code`. Its rendered view is drawn by the
   page (`rendered: 'host'`) and is the default; Ctrl+U shows the source, highlighted as today.
   A layout that is unified for now: a side-by-side layout is a separate follow-up (#125).
2. **What the view shows**, for each file in the patch:
   - a header that stays in view while its lines scroll: the path (`old → new` for a rename), a
     word for a new, deleted, renamed or binary file, and the `+N −M` counts;
   - each hunk's `@@` line, with the function name git puts after it;
   - every line with its old and new line numbers, and a `+` or `−` mark beside an added or
     removed line. The mark and a tint of the line show the change: never colour alone (marks 3:1
     in both themes);
   - "\ No newline at end of file", and git's "Binary files … differ", as notes.

   `git format-patch` output (and `git log -p`, `git show`) shows each commit as a header: subject,
   author, date, the message, then its files. Anything the parser doesn't recognise, such as text
   before the first file, shows as plain lines in their place: the view never refuses a file. A
   file with no file headers at all opens as source, as a `.diff` does today.
3. **Rows are lines.** Each row of the view is one line of the source, so the view keeps the place
   by line across Ctrl+U and live reload, and the outline lists the files and commits. Lines don't
   wrap: the view scrolls sideways, by keyboard too (←/→ on the focused view), as code does.
4. **Rows are drawn only while in view**, as the JSON tree draws them, so a patch of 500,000 lines
   opens and scrolls like a short one.
5. **Find (Ctrl+F) searches the source text** and shows each match on its row in the rendered view,
   since rows are lines. Change marks (ADR-030) mark the changed rows, as they mark source lines.
6. **No split view** in this version: a patch is read, rarely written. Ctrl+\ says so, as for JSON.
   Edit mode edits the source, as for every text format (ADR-013).
7. **Own parser, no new dependency.** It reads the unified format with git's extended headers. It
   is a pure function in `shared/`, linear in the input, with no backtracking regular expressions.
   A hunk ends where its `@@` counts say. If the counts are wrong, it falls back to the line
   prefixes (` `, `+`, `-`, `\`) and the hunk is marked as not matching its header.
8. **Limits** (starting values, set by the performance harness): over 20 MB or 500,000 lines, a
   patch opens as source with the "too large" banner.

## Options considered

| Option | Pros | Cons | Verdict |
|---|---|---|---|
| **Own parser, page-drawn view** | Fits ADR-018 as the tree and table do; the parser is small (the format is line-based) and fully ours to test; no dependency | Our own code for git's header variants | **Chosen** |
| diff2html | Parsing and a finished view, side-by-side included | Builds HTML strings through a template engine (we draw DOM nodes with text only, ADR-006), draws every row (no drawing only what's in view), optional highlight.js; we would use its parser and throw away its view | Rejected |
| parse-diff | Small, no dependencies, maintained (0.14.0, 2026-11) | Its output keeps no source positions (decision 3 needs every row's line) and no commit headers; wrapping and extending it would grow to the size of our own parser | Rejected |
| Keep the coloured source, add a file outline | Least work | Still no line numbers or per-file grouping; the main problem stays | Rejected |
| Highlight the code inside hunks by its language | Reads like the editor | A grammar per file, and a per-line highlight that breaks on hunks that cut a construct | Not now; a follow-up if asked |

## Consequences

### Positive
- Patches read by file and hunk, with real line numbers, at any size.
- Nothing new to install or trust; the parser is tested with git's own output for each case.

### Negative
- A fifth page-drawn view to keep (tree, table, reader, diff).
- `.diff` and `.patch` change format: a setting or habit that relied on them being `code` changes
  (the source view stays as it was).

### Risks
- **Patches in the wild vary** (other tools' headers, CRLF, mail wrapping). Mitigation: unrecognised
  text shows as plain lines in place, never an error; fixtures from git, GNU diff and a mailed patch.
- **The limits are guesses until measured.** Mitigation: the performance harness gains a large patch.
