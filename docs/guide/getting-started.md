# Getting started

galeo is for reading what coding agents write: plans, notes, logs, data and diffs. This page goes through one
round of the usual work: an agent works on a plan in a project, you follow along and check what it did, and you
tell it what to change.
It takes a few minutes, and links to the page with the details at each step.

## 1. Install galeo

On Ubuntu or Debian, the commands are on the website, under
[install](https://swestash.github.io/galeo/#install); [Installing galeo](install.md) covers Fedora, the
AppImage, the macOS and Windows previews, and what each install does. You get the `galeo` command, and `gal`
for short.

## 2. Open the plan

From the project's folder:

```sh
galeo plan.md
```

galeo starts, or adds a tab to the window you used last. The plan renders as you'd see it on GitHub, and the
status bar counts its tasks ("7 of 12 tasks"). Ctrl+U shows the source; Ctrl+\ shows both side by side.

Other ways to open files: double-click in Files, drag them in, or Ctrl+P to search for one
([Opening files](opening-files.md)).

## 3. Let the agent show you what it writes

Add this line to the agent's instruction file (`AGENTS.md`, `CLAUDE.md` or the like):

```markdown
When you want me to read a file, open it with `galeo path/to/file.md:LINE &` (or
`galeo file.md#heading &`): it opens in my galeo window, at that place.
```

Or, when it writes reports into a folder, watch the folder and open them as they arrive:

```sh
galeo --watch reports/
```

[Opening an agent's output](agents.md) has a hook that opens every file the agent writes, and
[Watching a folder](watching-a-folder.md) has the rest of the panel.

## 4. See what changed

Leave the plan's tab while the agent works. A tab whose file changed shows a blue `•`. Come back to it and
what changed since you left is marked with an amber bar, and the status bar counts the changes:

- **F7** and **Shift+F7** go to the next and previous change.
- **Compare with last commit** (click the change count) shows everything since the last commit instead.
- Ticked tasks show in the count, and the outline (Ctrl+Shift+O) counts each heading's.

[Following changes](following-changes.md) has the details.

## 5. Tell the agent what to change

Click a block of the plan (or select some text) and press **Alt+N** to note what should change; the notes
panel (**Ctrl+Shift+N**) lists them. **Copy notes** puts them all on the clipboard as one Markdown list, with
the file's path, each note's line and the text it is about: paste it back to the agent. The file itself is
never touched ([Notes](following-changes.md#notes)).

## 6. Find your way around

- **Ctrl+P** opens any file by name; **Ctrl+Shift+A** finds a tab you have open.
- **Ctrl+Shift+F** searches every open tab: the plan, the logs and the data at once.
- **Ctrl+Shift+P** lists every command by name, with its keys.

JSON opens as a tree, CSV as a table and logs with their levels coloured: see [Reading](reading.md) and the
pages for each file type.

## 7. Change something yourself

**Ctrl+E** turns on edit mode for the tab, and **Ctrl+S** saves. Clicking a task box ticks it in the file
straight away, without edit mode ([Editing](editing.md)).

## Next

- [Keyboard shortcuts](keyboard.md)
- [Tabs, windows and sessions](tabs-and-windows.md) and [profiles](profiles.md), one per project
- [Settings and custom CSS](settings.md)
- [Privacy](privacy.md): galeo makes no network connections
