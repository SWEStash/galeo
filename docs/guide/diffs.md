# Diffs and patches

**Diffs and patches** (`.diff`, `.patch`) open as a **diff**:

- Each file's header (its path, `old → new` for a rename, *new*, *deleted*, *renamed* or *binary*, and `+N −M`)
  stays on top while you scroll its lines, and every line shows its old and new line numbers, with a `+` or `−`
  beside an added or removed line.
- A patch from `git format-patch` (or `git log -p`) shows each commit's subject, author and date above its files,
  and the outline (Ctrl+Shift+O) lists the commits and files.
- Lines don't wrap: ←/→ scroll sideways.
- Find (Ctrl+F) searches the patch's text and shows each match on its line; change marks
  ([Following changes](following-changes.md)) mark the changed lines.
- Ctrl+U shows the highlighted text, on the same line.

A file with no diff in it (no `diff`, `---`/`+++` or `@@` lines) opens as source, and so does a patch over
20 MB or 500,000 lines.
