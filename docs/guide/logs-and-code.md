# Logs and code

## Logs

Logs open in source view, and End follows the end of a growing log; scrolling up leaves it, and the status
bar's **Follow** button turns it back on.

A log line shows its level as a badge (ERR, WRN, INF, DBG), its timestamp muted, its level word in the level's
colour and the keys of `key=value` pairs and JSON lines in colour; error and warning lines are tinted. Alt+Z
toggles wrapping.

![A log file with level badges and tinted error lines](../../site/screenshots/log.png)

## Code and data files

YAML, TOML and source code (TypeScript, Python, Rust, Go, shell,
C and many more) open in the source view, highlighted, and so do JSON's source and JSON Lines
(`.jsonl`, `.ndjson`).

- Ctrl+Shift+[ folds the block at the cursor and Ctrl+Shift+] unfolds it (on macOS Cmd+Alt+[ and Cmd+Alt+]),
  or use the markers in the gutter.
- The outline (Ctrl+Shift+O) of a YAML or TOML file lists its top-level keys (and TOML's tables).
