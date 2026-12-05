# Following changes

galeo keeps up with files that change on disk, shows what changed since you last read them, and keeps your
notes on what you read.

- **Live reload**: a file that changes on disk updates in place and keeps your place; the tab
  shows `↻` for a moment. A tab whose file changes while you read another one shows a blue `•`
  until you show it. F5 or Ctrl+R reloads by hand.
- **What changed**: when you come back to a tab, what changed in its file since you left it is
  marked with an amber bar (blocks in rendered Markdown, lines in the source view), and the status
  bar counts the changes. While you watch a tab, the marks add up. **F7** and **Shift+F7** go to
  the next and previous change; *Clear change marks* in the palette starts again from what is
  shown. Your own edits are never marked. galeo remembers what you last saw of each file in a tab,
  so after a restart a change made while it was closed is marked too.
- **Compare with last commit** (palette, or click the change count in the status bar): for a file
  in a git repository, the marks show what changed since the last commit instead, and the status
  bar says "2 changes since last commit". *Compare with last look* goes back. galeo runs the `git`
  on your `PATH` only to read the committed file, and never fetches anything; without git, or
  outside a repository, the status bar says so.
- **Task progress**: a Markdown plan with task items (`- [ ]`, `- [x]`) shows how many are done in
  the status bar ("7 of 12 tasks"), and the outline shows each heading's own count ("2/5"). Click a
  task box to tick it ([Markdown](markdown.md#task-boxes)).
- **Logs**: End follows the end of a growing log ([Logs and code](logs-and-code.md)).

A diff or patch file shows its own changes: see [Diffs and patches](diffs.md).

## Notes

To give feedback on what you read (an agent's plan, say), click a block or select
text and press **Alt+N** (or *Add note* in the palette or the right-click menu), type the note
and press Enter (Shift+Enter for a new line, Esc to cancel). Notes show in a panel on the right
(**Ctrl+Shift+N**, or click "2 notes" in the status bar); noted blocks are tinted. In the panel,
↑/↓ move between notes, Enter goes to a note's text, E edits it and Delete removes it.

**Copy notes** puts them all on the clipboard as one Markdown list, with the file's path, each
note's line and the text it is about, ready to paste back to the agent. Notes are kept for each
file in a tab, across restarts; when the file changes, a note follows its text, or says "Text no
longer in the file". Nothing is written to the file, and *Clear notes* deletes them.
