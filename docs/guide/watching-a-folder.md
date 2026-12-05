# Watching a folder

When an agent or a build writes reports into a folder, galeo can list them as they arrive:
`galeo --watch <folder>` from a terminal, or *Watch folder…* in the palette (a folder picker). A
window watches one folder; watching another replaces it.

- A **panel on the right** lists the files created or changed there since watching started, newest
  first: *new* or *changed*, the time, and the subfolder they are in. Files that were there before
  aren't listed until they change. Only the types galeo opens count, in subfolders up to 4 levels
  deep; the folders quick open skips (`.git`, `node_modules`, the `quickOpenExclude` setting…) and
  symlinked folders are left out, and so is anything whose real path is outside the folder.
- **Click or Enter** opens a file (Ctrl+Enter or a middle click: in a new window); it is then marked
  *opened*, and a later change marks it *changed* again. **Open all new** opens every file not
  opened yet, oldest first, and asks first when there are more than 20. The list keeps the newest 200.
- A Markdown file with task boxes shows how many are done after its name, **3/5**, counted as the status
  bar counts them, and kept current as the file changes. A file you have read before (a tab showed it)
  that changed since says **changed since read**, until a tab shows you the new text. **Open all
  changed** (in the panel or the palette) opens each of those; a new tab lands on the first change.
- The panel shares the right side with the outline: opening one closes the other. **Ctrl+Shift+D**,
  the folder button in the title bar or the status bar's "Watching reports/" toggles it; while it is
  closed, the button shows how many files aren't opened yet.
- If the folder is deleted, the panel says so and keeps its list; watching resumes once the folder is
  back. Past 1,000 subfolders, or where the system won't watch one, folders are checked every few
  seconds instead, and the panel says so.
- **Stop watching** (in the panel or the palette) ends it. Otherwise the watched folder comes back
  with its window after a restart, with the list empty.

The list comes from file names and times. The only files galeo reads without being asked are the
Markdown files in the list, up to 1 MB each, for their task counts and to compare them with what you
last read; only the counts and the changed state reach the window.

To have an agent open each file it writes instead, see [Opening an agent's output](agents.md).
