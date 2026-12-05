# Opening files

- **From a terminal**: `galeo file.md`, or several files at once; `galeo plan.md:42` opens at line 42.
  [The command line](command-line.md) has every option.
- **From Files**: double-click, or *Open With → galeo*. galeo can be the default app for
  Markdown, MDX, text, log, JSON, YAML, TOML, CSV and TSV files and source code. In Finder and
  Explorer, *Open With* offers it for the same types except source code.
- **Drag and drop**: drop files from Files onto the document (they open after the tab shown) or
  onto the tab bar (they open where the caret is). Dropping a folder opens quick open on it.
- **Quick open** (Ctrl+P, or *Quick open…* under the `+` in the tab bar): type part of a file name to search the open
  tabs, recent files and the repository of the file shown. Type `~/` or `/` to browse any folder.
  Enter opens the file; Ctrl+Enter opens it in a new window. Tab (or the ⇥ icon at the end of a row)
  fills in the highlighted file's path instead, to edit it or go on into its folder.
- **Open file…** (Ctrl+O, or under the `+` in the tab bar): the system's file chooser, starting in the
  shown file's folder (or your home folder). Each file you pick opens in a tab of the window.

The profile menu (Ctrl+Shift+M) has *Quick open…* and *Open file…* too, beside *New window*.

A file already open in the window gets focused, not opened twice, also when its name is typed in
another case on a disk that ignores case (macOS and Windows usually do). A path that doesn't exist opens
as a *missing* tab, which fills in by itself once the file is written.

## Which window a file goes to

Without `--profile` or `--new-window`, files open in the **last galeo window you used**, in any
profile; with `--profile NAME`, in that profile's last window, starting the profile if it isn't
running.

On GNOME Wayland an application can't tell which workspace you're on. If the last window you used
sits on another workspace, galeo adds the tabs there without moving you: GNOME shows a
"galeo is ready" notice and the taskbar entry asks for attention. Use `--new-window` (or drag
the file into the window in front of you) when you want it here.
