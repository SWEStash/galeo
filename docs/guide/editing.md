# Editing

galeo opens every file for reading; editing is a mode you turn on per tab.

## Edit mode

- **Ctrl+E** puts the shown file in edit mode: the source view takes your typing, the tab shows
  `✎`, and the status bar says *Editing*. Ctrl+E again goes back to reading. An empty file
  can't be edited. A file you opened from a link, a drop, quick open, *Open file…* or recent files asks once,
  naming its full path, before its first edit; files you open from Files or the command line
  don't ask.
- **Ctrl+U** in edit mode switches between the editor and the rendered view (or the tree or table)
  of your text, unsaved changes included; you stay in edit mode until Ctrl+E.
- **In split view**, edit mode keeps the rendered view beside the editor, and it follows your
  typing once you pause. If a preview takes too long to render (or can't be rendered), the last
  one stays with *Preview paused*, and the next pause tries again. Ctrl+U goes to the editor alone;
  a narrow window shows the editor.

## Typing

- **Find and replace** with **Ctrl+H**: while reading it turns on edit mode first, as Ctrl+E does;
  from the rendered view it goes back to the editor. The find bar gains a replace row. Enter or
  *Replace* swaps the current match and moves to the next; *Replace all* swaps them all, and one
  Ctrl+Z puts them back. The replacement is taken as typed.
- **Several cursors**: Ctrl+D adds the next match of the selection, Ctrl+Shift+L every match;
  Shift+Alt+↑/↓ adds a cursor above or below; Ctrl+click adds one where you click, and Alt+drag
  puts one on each line it crosses. Typing goes to all of them; Esc goes back to one.
- **Follow a link**: Ctrl+click its target, the URL itself, here or in the source view (Cmd+click on macOS). A
  file opens in a new tab. A link you just wrote needs saving first.
- **Tab** indents: at the cursor it adds the file's own indent (a tab, or its two or four spaces);
  with lines selected it indents them all. **Shift+Tab** takes one level off. To move the focus
  out of the editor with the keyboard, press **Esc** then **Tab**, or **Ctrl+M** (Control+M on
  macOS), which switches Tab between indenting and moving the focus. With the find bar open, the
  first Esc closes it.

## Task boxes

In edit mode, the rendered view (alone or in split) ticks them: a click (or Space)
changes the editor's line from `[ ]` to `[x]` and back; Ctrl+S saves it, Ctrl+Z undoes it. (While
reading, a click ticks the box in the file at once: see [Markdown](markdown.md#task-boxes).)

## Vim keys and spell check

- **Vim keys**: Settings → Editing → *Vim keys* gives edit mode Vim's normal, insert and visual
  modes; the status bar shows the mode beside *Editing*. `:w` saves, and the `+` register is the
  system clipboard (`"+y` copies, `"+p` pastes). galeo's own shortcuts still work, except that
  Ctrl+R redoes in normal and visual mode: F5 reloads. Off by default.
- **Spell check**: Settings → Editing → *Spell check* underlines misspelt words in edit mode (never
  while reading). Words already in the file are underlined once you type a word and a space in
  the editor; opening edit mode or moving the cursor doesn't start the check. Right-click one for suggestions and *Add to
  dictionary*, above the usual menu. On Linux galeo ships an English (US) dictionary; macOS and
  Windows use the system's spell checker and languages. Nothing is downloaded. Off by default.
  On Linux, added words go in `~/.cache/galeo/Custom Dictionary.txt`, one list for every profile;
  clearing the caches forgets them.

## Saving

- **Ctrl+S** saves. The file keeps its encoding, byte order mark and line endings, its
  permissions, and its symlink or hard links. The status bar says *Saved*, or why it didn't save.
- **Unsaved changes** show as `●` on the tab. Closing the tab, leaving edit mode, closing the
  window, quitting or deleting the profile asks first: *Save*, *Don't save* or *Cancel*.
- **A file that changes on disk** while you edit: with nothing unsaved, the editor takes the new
  text. With unsaved changes, your text stays and a bar says *File changed on disk*; nothing is
  saved until you choose. *Show diff* shows your text beside the file on disk, *Keep mine* lets
  the next save write over it, *Load theirs* replaces your text with it. If the file was deleted,
  the bar offers *Keep mine* or *Save again*, which writes it back with its encoding and line
  endings. A read-only file isn't saved either.
- **A save cut short** (galeo or the computer stopped mid-write) can leave a hidden
  `.<name>.<id>.tmp` beside the file; the file itself is untouched. The next save of that file
  removes such leftovers once they are an hour old, and says so in the terminal galeo runs in.
- **If the window crashes**, unsaved text you typed more than a second before comes back in its
  tab, still unsaved. galeo keeps it in memory only: never in a file of its own.
