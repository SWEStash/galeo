# galeo — UX specification

- **Status**: Approved (2026-09-26)
- **Date**: 2026-09-25 (updated 2026-09-26; v0.3 additions 2026-10-15, v0.4 2026-10-21, v0.5 2026-10-29)
- **Covers**: v0.1 "reader" (and v0.2 "editor" to v0.5 "platforms" where marked)
- **Related**: [PRD](../PRD.md) · ADRs [001](../decisions/ADR-001-app-shell-stack.md)–[028](../decisions/ADR-028-default-app-known-types-on-macos-windows.md)
  (notably [002](../decisions/ADR-002-window-and-tab-model.md), [004](../decisions/ADR-004-security-and-zero-network.md),
  [005](../decisions/ADR-005-profiles-and-session-persistence.md), [006](../decisions/ADR-006-renderer-ui-framework.md)) ·
  [Threat model](../security/threat-model.md)

This document defines *what the user sees and does*: surfaces, flows, states, the keyboard map,
theming and accessibility. It does not choose libraries or internal structure (those belong to
the [decision records](../decisions/)).

## 1. Design principles

1. **A browser tab for documents.** Opening, switching and closing feel like Chrome: instant,
   predictable, keyboard-first. If a behaviour exists in Chrome, copy its semantics unless there
   is a reason not to.
2. **Reading first, chrome last.** The document owns the window. UI is one tab bar and one slim
   status bar; everything else is summoned (palette, find, outline) and dismissed with Esc.
3. **Never lose my place.** Scroll position survives tab switches, hibernation, live reload,
   restarts and file renames that come back.
4. **Never surprise-write.** Read-only is the default; nothing is ever written into user folders
   without an explicit save (v0.2).
5. **Quiet, honest states.** Every file condition (missing, binary, huge, blocked remote image)
   has a clear, calm state with a next action — never a blank pane or a crash.
6. **No perceived waiting.** Nothing shows a spinner under 150 ms; work that may exceed it shows a
   skeleton, never a modal.

## 2. Surfaces

```
┌──────────────────────────────────────────────────────────────────────────┐
│▌acme │ plan.md ● │ handoff.md │ agent.log ⇣ │ ADR-003.md │ + ▦ ⌕ ⋯ ─ □ ✕ │  ← tab bar (title bar)
├──────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│            # Execution plan                                              │
│            Lorem ipsum… (reading column, centred, ~72ch)                 │  ← document area
│                                                                          │
│                                                                          │
├──────────────────────────────────────────────────────────────────────────┤
│ ~/plan.md  Source · Read-only  UTF-8  412 ln · 2,310 words · 10 min      │  ← status bar
└──────────────────────────────────────────────────────────────────────────┘
```

| Surface | Role | Summon / dismiss |
|---|---|---|
| **Tab bar** (merged with title bar, client-side decorations) | Profile chip (name + accent colour, left edge), tabs, new-tab button after the last tab, (v0.7) the tools `▦` Tab overview, `⌕` Search tabs and `⋯` Commands at the far right, window controls. A tab fits its name (96–200 px) and shows `✕` on hover, when shown or focused; short lines separate the tabs not shown | Always visible |
| **Document area** | Rendered or source view of the active tab | Always visible |
| **Status bar** | Path (click → copy menu), view mode ((v0.7) a menu of the views, wrap and outline), read-only/edit state ((v0.10) with Vim keys, Vim's mode beside it), encoding, the document's metrics: line count (source and log views only: the rendered and reader views wrap to the window), word count and reading time (Markdown prose — not code, math, diagrams or front matter — and `.txt`; about 230 words a minute), live-reload indicator; (v0.6) a Markdown document's task items done of all ("7 of 12 tasks", once rendered) and its change marks ("3 changes", F20); (v0.3) a table's options (separator and header, a menu); the tab's zoom when it isn't 100 % and (v0.3) its reader width when it differs from the setting ("96 ch", "Full width"), (v0.7) each reset by a click; (v0.7) a log's Follow toggle | Always visible; can be hidden in settings |
| **Quick open** | Fuzzy file finder: open tabs, recent files, repo of active file | Ctrl+P / Esc |
| **Search tabs** (v0.4) | The window's open tabs and recently closed tabs by name and folder (F16) | Ctrl+Shift+A / Esc |
| **Tab overview** (v0.4) | Every tab of the window as a grid of cards; activate, close, reorder (F17) | Ctrl+Shift+E, the palette / Esc |
| **Find in all tabs** (v0.4) | Matches in the source text of the window's tabs, by tab, each with its line (F19) | Ctrl+Shift+F, the palette / Esc |
| **Side tab panel** (v0.4) | The tabs as a vertical list on the left, when the profile's setting puts them there (F18) | Setting; the panel button or Ctrl+Shift+B collapses and expands it |
| **Command palette** | Every command by name, with its shortcut; also "About galeo" (version, licence, third-party notices), which v0.3 adds to the profile menu and Settings | Ctrl+Shift+P / Esc |
| **Find bar** | In-document search, top-right overlay, clear of the outline when it is open | Ctrl+F / Esc, or its × (v0.11) |
| **Outline panel** | Heading tree of the active Markdown document (top-level keys for YAML and TOML), right side; (v0.6) a heading with task items under it (up to the next heading) shows them done of all, "2/5", at the end of its row, read as "(2 of 5 tasks done)" | Ctrl+Shift+O (toggle) / Esc, or its × (v0.11) |
| **Viewer** (diagrams and images) | One Mermaid diagram or document image filling the window, fitted: zoom (− / + buttons and keys, the wheel around the pointer), pan (drag, arrows), 0 fits, 1 shows it at 100 %; (v0.7) a diagram's Save as SVG… or Save as PNG… (main asks where); a name too long for the bar ends in `…` with a **More** button: it, or a click on the name, opens the full text below the bar (wrapped, up to a quarter of the window, then it scrolls), and **Less** or a click on the text closes it; the zoom stays, and 0 fits the space left | A diagram's or image's ⤢ Expand button (on hover or keyboard focus), or a click on an image that isn't a link; images smaller than 48 px both ways (icons, badges) don't offer it / Esc, focus back on the button (owner, 2026-10-06) |
| **Profile menu** | Switch / new / rename / delete profile, open profile settings, About galeo (v0.3); (v0.7) New window and Settings; (v0.12) Quick open… and Open file…, each item showing its key | Click profile chip or Ctrl+Shift+M |
| **Watched folder panel** (v0.8) | The files created or changed in the window's watched folder, newest first (F21) | `--watch`, *Watch folder…*, the title-bar folder button, Ctrl+Shift+D / its close button |
| **Settings tab** | Global and per-profile settings, opened as a special tab | Ctrl+, |

**Window title** (used by GNOME's overview and Alt+Tab): `<file name> · <profile> · galeo`.

(v0.7) `▦` Tab overview, `⌕` Search tabs and `⋯` Commands (it opens the command palette) sit at the
bar's far right, before the window controls, while `+` stays after the last tab (in the tab bar or,
with tabs on the left, the title bar); the look is [visual-refresh.md](visual-refresh.md).

(v0.7, the [mouse paths review](mouse-paths.md)) The profile menu has New window and Settings; the
status bar's view name is a menu (views, wrap, outline), a log has a Follow toggle, and a click on
the zoom or reader width resets it; a tab has a right-click menu (F4).

## 3. Flows

### F1 — Open from the terminal

```mermaid
flowchart TD
  cmd["$ galeo [--profile P] [--new-window] [--watch DIR] [--no-sandbox] file…"] --> running{galeo running?}
  running -- no --> start[start in profile P, else the last used, else the default<br/>→ restore P's session, hibernated<br/>→ open the files as new tabs, the first one shown]
  running -- yes --> forward[forward the arguments to the running instance;<br/>the command exits at once]
  forward -- "--new-window" --> newwin[a new window in the target profile]
  forward -- "--profile P, running" --> plast[P's last-focused window]
  forward -- "--profile P, stopped" --> pstart[start P, restoring it → its last-focused window]
  forward -- no profile --> anylast[the last-focused galeo window, any profile]
```

- Flags may come before or after file names. After `--` everything is a file
  (`galeo -- -notes.md`), and an unknown option is refused before anything starts.
- Files already open in the target window are **focused, not duplicated**, also when the name differs only
  in case and names the same file (a case-insensitive disk).
- A path that does not exist opens a tab in the *missing* state (so typos are visible, and the tab
  recovers if the file is created — useful when an agent is about to write it).
- `galeo` with no files: bring the target window forward (or open an empty window).
- (v0.12, #88) A file named `path:42`, `path:42:7` or `path#heading` opens at that place: the source view
  with the caret on the line (at the column), the rendered view at the block holding it, a heading as a
  link to it lands (F11). The place comes off only when the file without it exists and the name as typed
  doesn't. Forwarded, it moves a tab the window already has.
- The target window is **not** force-raised (ADR-005): if it is on another workspace, GNOME shows
  a "galeo is ready" notice and the user stays where they are. Its taskbar entry asks for
  attention until the window is focused.

### F2 — Double-click / Open With from Files

Same as F1 with no profile: goes to the last-focused galeo window, or starts the last-used
profile. Multiple selected files open as tabs in selection order.

### F3 — Drag and drop from Files

- Hover over the **document area** → the area shows a drop overlay "Open N files here".
  Drop → tabs inserted after the active tab; the first dropped becomes active.
- Hover over the **tab bar** → an insertion caret between tabs follows the pointer.
  Drop → tabs inserted at the caret.
- Dropping folders: v0.1 opens Quick open scoped to that folder (does not open every file).
- Unsupported or binary files still open, in the *can't display* state (the user learns why).
- Dragging a tab to another window, or out of every window: see F15 (v0.3).

### F4 — Tabs and the lifecycle

- New tabs open after the active tab (Chrome order). Middle-click or Ctrl+W closes;
  Ctrl+Shift+T reopens closed tabs, and after a closed window, the whole window.
- (v0.4) Search tabs finds an open or recently closed tab by name (F16); the tab overview shows
  them all at once (F17); a profile can put its tabs in a list on the left (F18); find in all tabs
  searches their text (F19).
- (v0.7) A right-click on a tab, a side-panel row, a collapsed marker or an overview card (or the context-menu key,
  Shift+F10, on a focused one) opens its menu, which main builds: Close tab, Close others, Reopen
  closed tab, Move to new window, Move to window…, Copy path, Reveal in Files, Pin or Unpin tab, each
  greyed out where it doesn't apply (the moves need another tab, Close others another unpinned one;
  the Settings tab offers only the closes and Reopen). Each runs on that tab as its shortcut or
  palette command does; Move to window… shows the tab first. (v0.8) Close others closes the window's
  other unpinned tabs; each with unsaved changes is shown and asks first, and Cancel keeps it and
  the ones after it.
- (v0.7) **Pinned tabs**: *Pin or unpin tab* (palette, the tab's menu). Pinned tabs stay first, in
  both layouts and the overview, with a pin before the name; a screen reader hears "pinned". A
  pinned tab moves only among pinned tabs (and an unpinned one only among the others), new tabs
  open after them, galeo hibernates one only when memory runs short and no other tab is left to
  hibernate, and a pinned tab stays pinned after a
  restart, a reopen or a move to another window. In the tab bar it has no `✕`: Ctrl+W, a middle
  click or its menu close it. The Settings tab can't be pinned.
- Hibernation is invisible except that a hibernated tab's label is slightly dimmed. Waking must
  land at the saved scroll position before first paint (no jump).
- Tabs with duplicate file names show the shortest distinguishing parent (`acme/plan.md`,
  `beta/plan.md`). Tooltip always shows the full path.
- Tab indicators (always icon **and** tooltip text, never colour alone):

  | Indicator | Meaning |
  |---|---|
  | `⇣` | Log in follow-end mode |
  | `↻` (brief) | Reloaded from disk just now |
  | `•` (link colour) | (v0.6) The file changed on disk while another tab was shown ("changed on disk"); cleared when the tab is shown. Also in tab search and the tab overview. A tab not read since galeo started gets none |
  | `✕` struck label | File missing |
  | `⚠` | Crashed (not auto-rendered again) |
  | `✎` | Edit mode (v0.2) |
  | `●` | Unsaved changes (v0.2) |

### F5 — Profiles

- **Create**: `galeo --profile NAME` creates it on first use, with a toast "Created profile 'NAME' ·
  Undo" (Undo deletes it and re-routes the files), or Profile menu → New profile (name + accent
  colour picked from a preset palette; theme inherited from global).
- **Switch**: Profile menu lists running profiles (focus their last window) and stopped ones
  (start them, restoring their session). (v0.12) Switching from a window with no tabs and no
  watched folder closes it once the other profile's window shows; a window with either stays.
- **Rename / recolour**: Profile menu → Edit. Renaming keeps sessions and settings.
- **Delete**: confirmation dialog naming what is lost ("the profile's session and settings; your
  files are not touched"). The `default` profile cannot be deleted. (v0.7) Deleting a profile also
  removes its launcher, if galeo wrote one.
- (v0.7, Linux) **Profile launcher**: Settings → Profile launcher → *Add to applications* adds
  "galeo · <profile>" to the desktop's applications, which opens galeo in that profile (by its id, so
  a rename doesn't break it; from v0.8 the entry takes the new name) and opens files with it; *Remove from
  applications* takes out only that profile's entry. It runs the AppImage or the galeo package's
  command; a run from source has none, and says so.
- (v0.9, #40, Windows) *Add to Start menu* writes a "galeo · <profile>" shortcut beside galeo in the Start
  menu, running the installed or portable `.exe` with `--profile <id>`; renames and deletes follow it as on
  Linux, and the uninstaller removes these shortcuts. A shortcut of that name that isn't galeo's for the
  profile stays, and the result says so. (macOS) galeo's Dock menu lists every profile under "New window
  in", kept current; Settings says so instead of offering buttons.
- Closing the last window of a profile stops the profile and keeps its session for next time
  (Chrome semantics). Closing one of several windows discards that window's tabs, recoverable
  with Ctrl+Shift+T while the profile runs.
- Quitting (Ctrl+Shift+Q) closes all profiles; each restores its session next time.

### F6 — Session restore

On profile start: all windows reappear with their tabs **hibernated**, each window's active tab
rendered first. "Restore previous session" (palette and Profile menu) goes back to one of the
last 3 saved sessions. Missing files get the *missing* state (they are not removed). Window size and
position are restored where the platform allows (GNOME Wayland decides placement; workspace
placement is not restorable on Wayland).

### F7 — Live reload

- When a visible file changes: re-render in place, keep the reading position anchored to the
  nearest heading/line above the viewport top; show `↻` on the tab for ~1 s. No banner, no
  flash, no scroll jump.
- If the file is being rewritten rapidly (an agent streaming), updates are coalesced (at most a
  few per second) so reading stays stable.
- Log files in follow-end mode scroll to the new end; otherwise they stay put.
- Rename/delete → *missing* state; if the path reappears, the tab recovers automatically.
- F5 / Ctrl+R forces a re-read.

### F8 — Quick open (Ctrl+P)

```
┌ Quick open ─────────────────────────────────────────┐
│ > plan                                              │
│ OPEN TABS                                           │
│   plan.md                ~/git/acme/.local/plans    │
│ RECENT                                              │
│   v0.1-plan.md           ~/git/beta/.local/plans    │
│ IN acme (git root)                                  │
│   .local/plans/plan-old.md                          │
│   docs/decisions/ADR-003-plan.md                    │
└─────────────────────────────────────────────────────┘
```

- Opens instantly with open tabs + recent files; repo results stream in (no blocking scan).
- Matching: the query's letters in order (file-name letters, letters in a row and word starts rank first).
  An open tab or recent file is listed only when the query's last letter can fall in its file name
  (typing docs/no finds a tab showing docs/notes.md), since a long folder path spells most short queries; the
  repository's files match on their whole path below the root.
- Scope = git root of the active tab (else its folder); shown in the section header. Includes
  git-ignored files and dot-folders. Skips folders and files named `.git`, `node_modules`, `dist`,
  `build`, `out`, `target`, `coverage`, `.venv`, `venv`, `__pycache__`, `.next` or `.cache`,
  wherever they are; the setting adds names (no ignore file, no globs in v0.1). Symlinked folders
  are not entered. The walk stops at 50 000 files, 32 levels or 3 s, and the section says so.
- ↑/↓ select, Home/End move the caret in the field, Enter opens (focuses if already open),
  Ctrl+Enter opens in a new window, Esc closes and returns focus to the document.
- Empty query shows open tabs and recent files; "no matches" shows the scope and a hint to type
  a path (`~/…` or `/…`, or a drive such as `C:\…` on Windows, jumps to arbitrary paths).
- Tab types the highlighted result's path into the field (`~/…` or absolute) instead of opening it,
  so the reader can edit it or go on into its folder; Enter then opens it. A small fill icon at the
  end of the row under the pointer and of the highlighted row does the same with the mouse. Each
  row's description tells a screen reader that Tab fills in its path; filling says "Filled …".
  With no result highlighted, Tab moves focus as usual.
- (v0.12, #123) The list never scrolls sideways: a name too long for its row wraps, and its folder
  goes under it, losing its start rather than its end. Tab search lists rows the same way.
- The tab bar's `+` button opens it too: (v0.12, #80) its menu has *Quick open…* (Ctrl+P) and
  *Open file…* (Ctrl+O, the system's file chooser), each showing its key.

### F9 — Find in document (Ctrl+F)

Overlay at top-right with query, `n of m`, previous/next (Shift+Enter / Enter, F3 / Shift+F3),
case-sensitivity toggle. Works in rendered and source views (source view searches raw text).
Matches highlighted; the current match scrolls into the middle third of the viewport. Esc closes
and keeps the scroll position at the current match. (v0.11, #70) The bar's × button closes it
too. With text selected on one line, in the rendered view or the editor, Ctrl+F puts it in the
field and starts from it, also when the bar is already open. A selection over several lines
leaves the field as it was. (v0.12, #112) A current match inside a closed `details` (collapsed
front matter, or one in the Markdown) opens it, and it stays open after the bar closes.

In edit mode, Ctrl+H opens the same bar with a replace row (v0.2): *Replace with*, *Replace*
(or Enter in that field) swaps the current match and selects the next, *Replace all* swaps every
match as one undo step and announces "Replaced N". The replacement is literal, like the query.
In split view the bar then searches the source pane, the only one replace can change; from the
rendered view alone, Ctrl+H goes back to the editor first (#78). (v0.11, ADR-038) While
reading, Ctrl+H turns on edit mode first, as Ctrl+E does (with main's question for a file the
reader didn't hand over), then opens the replace row; the view becomes the editor, and split
stays split. The palette's *Find and replace* can't turn on edit mode, so while reading it says
so in the status bar. Leaving edit mode closes the replace row and keeps find open.

### F10 — Views

- Markdown opens **rendered**; Ctrl+U toggles **source** (read-only, line numbers, wrap).
  YAML frontmatter appears at the top as a collapsible, highlighted YAML block (shown, never
  interpreted). (v0.6) Front matter made only of `key: value` lines shows instead as an open list of
  its fields, the values as written (one pair of outer quotes removed); anything else (nesting,
  lists, multi-line values, TOML) keeps the collapsed source block.
  (v0.6) A top-level quote whose first line is `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]` or
  `[!CAUTION]` shows as a callout: an icon and the type's title in its colour, as on GitHub; other
  types stay quotes.
  The toggle keeps the reading position (rendered block ⇄ source line).
- `.txt` opens in the **reader** view: proportional font, reading column, preserved line breaks.
- `.log` opens in the **log** view: monospace, line numbers, level highlighting
  (ERROR/WARN/INFO/DEBUG, also as text badges; error and warning lines tinted), and in colour (v0.4)
  the timestamp (muted), the level word (its level's colour) and the keys of `key=value` pairs and
  JSON lines (the key colour), the text unchanged; follow-end mode:
  pressing End enables it; scrolling up disables it.
- Alt+Z toggles line wrapping in source/log views.
- (v0.7) The status bar's view name opens a menu of the views the document has (Rendered, Source,
  Split), then Wrap and Outline where they apply; a log shows a Follow toggle (pressed while it
  follows). They run *Show rendered / source / split view*, *Toggle wrap*, *Toggle outline* and
  *Toggle follow (logs)*, with the same rules as their keys (no rendered view while editing).

- (v0.13) **Crowded tables** in rendered Markdown and MDX. Inline code, and links whose text is a URL, a path or a
  file name, stay on one line up to 32 characters; longer ones wrap within about that width, or with the words
  around them in a cell of long text. A column with a line of over 64 characters of words is at least about 24
  characters wide; a label that wraps once or twice doesn't widen its column. Only then does the table scroll
  sideways. A PDF fits tables to the page by its own rules (§6).

### F11 — Links and navigation

- Click a relative link to a supported file → navigates **in the same tab**, with per-tab
  back/forward (Alt+← / Alt+→), like a browser. Ctrl+click or middle-click → new background tab.
- `#anchor` links scroll within the document and are part of back/forward history.
- A link's target (in this document or another) lands about a sixth of the view below the top, at
  least three lines, and is tinted for 1.5 s, then the tint fades out over a second (#75, #79). An
  empty anchor (`<a id>` starting a table row, list item or paragraph) tints that row, item or
  paragraph. A link opened in a new tab lands and marks the same way when its tab is first shown. The
  outline names the target until the reader scrolls. Choosing a heading in the outline still puts it
  at the top, unmarked.
- (v0.7) The document's right-click menu, which main builds: Back and Forward (greyed out without
  history), Find…, Reload, Edit (main's own Ctrl+E) or Save while editing, in a JSON tree Expand all,
  Collapse all and Copy JSON path, on rendered Markdown Copy as rich text and Export to PDF…, then Open with default
  app, Reveal in Files and Copy path. The page tells main only whether a tree or rendered Markdown
  shows; each choice runs as its key does. (v0.10) With spell check on, a misspelt word's
  suggestions and Add to dictionary come first (F12). (v0.13) On a link, **Copy link** comes first, above a
  line: a web or mail link's URL as written, a file link's absolute path with any `#anchor`; a link within
  the document has none.
- (v0.13) **Where a link leads.** While a link is hovered or has keyboard focus, the status bar shows its target
  over the path, with no delay: a web or mail link's address as the browser would get it (a look-alike host in
  its `xn--` form), a file link's resolved path (`~/…`) with any `#anchor`, `#anchor` within the document. The
  path comes back on the next frame. A long target is cut in the middle, never inside a web address's host.
  With the status bar hidden, a label in the document's bottom-left corner shows it. A link that would open
  nothing shows nothing. Not announced: the link is; its own title stays its tooltip.
- (v0.13) **Following a link in the source.** In a Markdown file's source view and in edit mode, Ctrl+click
  (Cmd on macOS) on a link's target (the `(url)`, a definition's, an autolink or a bare URL) follows it: web
  and mail links go to their app, a file opens in a new background tab, `#anchor` moves to its line. With the key held,
  the target under the pointer is underlined and the status bar shows where it leads. A plain click only
  places the cursor; Ctrl+click anywhere else, a link's text included, adds one in edit mode. Main knows
  the links of the file as saved (SR-04), so for one just written the status bar says to save first.
- `http(s)`/`mailto` links → open in the system browser/mail client. First time per profile, a
  one-line hint appears in the status bar ("External links open in your browser"); no dialog.
  Only links actually present in the document can be opened (ADR-004). **Burst guard**: if one
  document triggers more than 3 external opens within 10 s, a dialog asks "This document is
  opening many links. Allow?" (Allow / Block for this tab).
- Links to missing files → open a tab in the *missing* state. (v0.6) Before that, a link whose local
  file doesn't exist shows a wavy underline (`--galeo-color-link-missing`), "File not found" as its
  tooltip and "file not found" for screen readers; main checks the document's own links after each
  render (at most 500), so the marks follow the document as it changes.
- Images: local relative images render; remote images show a placeholder with the host name and
  "remote content blocked" (never fetched).

### F12 — Edit and save (v0.2)

- Ctrl+E toggles edit mode on the active tab (source view becomes editable, `✎` on tab, status bar
  says "Editing"). Ctrl+E again returns to read-only (disabled while unsaved changes exist → offers
  save/discard). A file opened from a link, a drop, quick open or recent files first asks in a
  native dialog naming its full path: *Edit* / *Cancel* (Cancel is the default), once per file
  per tab (ADR-015).
- (v0.11, #78) Ctrl+U in edit mode switches between the editor and the rendered view (tree, table)
  of the editor's text, unsaved changes included, as split's preview does; edit mode stays on, and
  coming back puts the caret where it was. Ctrl+\ out of split goes back to the single view the
  reader had, in edit mode too. Ctrl+H from the rendered view goes back to the editor first.
- (v0.6) Task boxes (ADR-031). Reading: a click (or Space) on a box asks main to flip `[ ]` ↔ `[x]`
  on its line in the file; the box shows the file's state, so it changes once the new text is in,
  which isn't marked as a change (F20). Refusals say why in the status bar ("The file changed on
  disk: tick again once it shows", "This box isn't a task item in the file", …). In edit mode the
  rendered view (alone or in split) ticks the editor's text instead, as an ordinary edit (unsaved until Ctrl+S,
  undone with Ctrl+Z).
- Ctrl+S saves (atomic); status bar shows "Saved" briefly. Unsaved `●` on tab.
- (v0.10, #51) **Vim keys**, a setting (Settings → Editing, off by default) that applies to open
  editors at once: edit mode starts in Vim's normal mode, and the status bar shows the mode as a
  chip beside "Editing" (NORMAL, INSERT, VISUAL, REPLACE; a live region). `:w` saves as Ctrl+S
  does; the `+` register is the system clipboard (`"+p` asks main to paste, as Ctrl+V). galeo's
  shortcuts keep their keys, except Ctrl+R: Vim's redo in normal and visual mode (F5 reloads).
- (v0.10, #52) **Spell check**, a setting (Settings → Editing, off by default), live like Vim keys:
  the editor in edit mode is checked, nothing else (the page root says `spellcheck="false"`).
  Chromium starts checking once the reader types a word; a right-click on a misspelt word puts up
  to five suggestions (or "No suggestions") and *Add to dictionary* above the document menu (F11),
  and main makes the replacement or adds the word. Linux: Chromium's English (US) Hunspell
  dictionary, shipped with galeo; macOS and Windows: the system's checker. Nothing is downloaded.
- Closing a tab/window/profile, or quitting, with unsaved changes → dialog: Save / Don't save / Cancel
  (focus on Save; Esc = Cancel). Closing the window or quitting again while that dialog is open →
  a native dialog from main: *Keep waiting* (default) / *Close without saving*.
- **External change while dirty** → non-modal bar above the editor: "File changed on disk" with
  *Show diff*, *Keep mine*, *Load theirs*. Nothing is overwritten until the user chooses. *Show
  diff* opens a read-only side-by-side diff (mine | theirs). A file deleted while dirty offers
  *Keep mine* and *Save again* (there is nothing on disk to diff). A file that turns into one
  that can't be shown as text offers only *Load theirs*. Ctrl+S waits for the choice.
- External change while in edit mode but clean → silently reload (same as F7).

### F13 — Split view (v0.2)

Ctrl+\ toggles source | rendered side by side (source left). Scrolling either pane keeps the
other aligned at block level; the preview updates as you type (debounced). The divider can be
dragged, or moved with the arrow keys when focused; double-click or Home resets 50/50. A window
too narrow for two panes (about 700 px) shows one view until it widens: the source while
editing, the rendered view otherwise. A preview that takes too long to render keeps the last
good one with a notice, without leaving split. In MDX files, imports are hidden and JSX components render as
labelled placeholder boxes (`<Callout>` with its props listed).

### F14 — Rich views (v0.3)

- **JSON** opens as a **tree**: the top level expanded, each node showing its key, its type and a
  short preview (`{3 keys}`, `[120 items]`, the value for strings and numbers), in the JSON source
  view's colours (v0.4): keys, numbers, `true`, `false` and `null` in one, strings in another,
  previews muted. ↑/↓ move, →/←
  expand/collapse (or move to the child/parent), as in the ARIA tree pattern; a click focuses a
  node, and its arrow or a double-click opens or closes it. *Expand all nodes* / *Collapse all
  nodes* and *Copy JSON path* (`$.items[3].name`, the focused node's; not the file's *Copy path*)
  are commands in the palette. Find (Ctrl+F) in the tree points to the
  source view, where the whole text is searched. Ctrl+U toggles the highlighted source, keeping the place (node ⇄ line).
- Invalid JSON opens in the source view, with a banner "Not valid JSON: line L, column C" and the
  cursor at that point. Fixing it in edit mode and saving brings the tree back.
- **CSV and TSV** open as a **table**: a header row that stays in view, row numbers, cells that
  keep their text on one line (the full value in the tooltip and when the cell has focus), and
  horizontal scrolling for wide tables. Arrow keys move between cells (on macOS Cmd+arrows jump to the
  first or last row and the row's ends). The separator is found
  from the first lines (comma, semicolon, tab or pipe; a `.tsv` keeps tabs), and the first row is
  the header. **Table options** in the status bar (`Auto (;) · Header`) set the separator and
  whether the first row is a header for that tab, kept with it; the palette has the same commands,
  Settings the defaults (ADR-021). `.psv` opens as a table, and the palette's *Show as table* shows
  any other text file as one. Ctrl+U shows the raw text;
  Ctrl+\ puts the table beside its source (F13), rows aligned with their lines, and the table
  follows the text while editing.
- (v0.12, #124) **Diffs and patches** (`.diff`, `.patch`) open as a **diff**, drawn only where in
  view (ADR-039): one row per line, with its old and new line numbers and a `+` / `−` mark beside
  an added or removed line (and a tint: never colour alone). Each file starts with a header row
  (path, `old → new` for a rename or copy, *new* / *deleted* / *renamed* / *binary*, `+N −M`,
  "counts don't match" when a hunk's lines didn't match its `@@` line) that stays on top while its
  lines scroll; each hunk's `@@` line keeps the function name git puts after it; "\ No newline at
  end of file" and binary notes are muted. `git format-patch`, `git log -p` and `git show` output
  shows each commit's subject, author and date above its message and files. Text the reader
  doesn't recognise shows as it is, in place. Lines don't wrap: the view scrolls sideways (←/→ on
  the focused view). The outline lists the commits and files. Find searches the source text and
  highlights each match on its row; change marks (F20) mark rows. No split (Ctrl+\ says so); Ctrl+U
  toggles the highlighted source, keeping the line. A file with no file headers or hunks opens as
  source, quietly; over 20 MB or 500,000 lines, as source with the too-large banner.
- **YAML, TOML and source code** open in the **source** view with syntax highlighting, fold
  markers in the gutter and, for YAML and TOML, an outline of the top-level keys (Ctrl+Shift+O).
- Edit mode (Ctrl+E) always edits the source; leaving it, or saving, refreshes the tree or table.
- Live reload keeps the place: the same node (by path) or row stays at the top.

### F15 — Move a tab to another window (v0.3)

- Drag a tab over **another window's tab bar** (same profile or another one), anywhere on it,
  including its empty part and the bar of a window with no tabs: the insertion caret of F3 shows;
  drop → the tab moves there, at the caret, and becomes that window's active tab. The window isn't
  raised: it is already under the pointer (ADR-019).
- Drop **outside every galeo window**, on the desktop or on another application → the tab opens in
  a new window of its profile, which stays
  open with its other tabs. The desktop places the new window. A window's only tab dropped outside
  stays where it is. Esc with the pointer outside the window counts as a drop outside.
- The tab keeps its back/forward history, view, scroll position, zoom, reader width, split and
  edit mode. Unsaved text moves with it (`●` stays); its undo history doesn't.
- Into **another profile**, the tab becomes that profile's: it is saved in that profile's session
  and takes its look. The source profile's session no longer has it.
- The window the last tab leaves closes; if it was its profile's last window, the profile stops
  (F5).
- The **Settings tab** doesn't move.
- **Keyboard**: the palette's *Move tab to new window* and *Move tab to window…* (a list of the
  other windows, named by profile and active tab) do the same, and focus the window the tab went to.

### F16 — Search tabs (v0.4)

- Ctrl+Shift+A (also in the palette) opens a list over the document, like quick open: a search
  field, then a section **Open tabs** and a section **Recently closed** (this window's last 25
  closed tabs, newest first). Each row shows the file name and its folder; an empty query lists
  everything.
- Typing matches the name and the full path, fuzzy, as quick open does. ↑/↓ select, Home/End move
  the caret in the field, Enter on an open tab shows it, Enter on a closed tab reopens it where it
  was, with its history, zoom and reader width. Esc closes the list and returns focus to the
  document.
- Unlike quick open (F8), it never lists files that aren't tabs: it answers "where is that tab",
  not "open a file". Closed windows stay with Ctrl+Shift+T.
- The list holds only tabs of this window, so of one profile.
- (v0.7) The `⌕` button at the bar's far right, beside `▦`, opens it.

### F17 — Tab overview (v0.4)

- Ctrl+Shift+E (also in the palette and from a button at the tab bar's end) shows the window's
  tabs as a grid of cards, in tab order, over the document.
- A card shows the file name, its folder, an icon for the kind of file and the tab's indicators
  (F4, with their text); the active tab's card is marked. Cards show no document content, so
  hibernated tabs cost nothing.
- Keys: arrows move between cards, Home/End to the first and last; Enter (or a click) shows that
  tab and closes the overview; Delete or Ctrl+W closes the focused card's tab (the unsaved-changes
  guard applies, and Cancel leaves the focus on the card); Ctrl+Shift+PgUp/PgDn move the card, and
  so the tab, one place. Esc or Ctrl+Shift+E closes the overview and returns focus to the document.
- A card's ✕, shown on hover and on the focused card, closes its tab with the mouse; it is not in
  the Tab order, as Delete does the same.
- Dragging a card moves the tab within the window; the tab bar shows the new order when the
  overview closes. Moving a tab to another window stays a tab-bar drag (F15).
- A screen reader hears each card's name, folder, indicators, format and position ("plan.md ~/docs,
  unsaved changes, Markdown, 3 of 9"); the shown tab's card adds "shown now".

### F18 — Tabs on the left (v0.4)

- A per-profile setting, *Tabs on the left* (also *Put tabs on the left* / *Put tabs on top* in
  the palette), moves the tabs from the tab bar into a side panel on the window's left.
  - Each tab is a row of two lines: the file name with its indicators, then a shortened folder
    below it.
  - The tooltip has the full path.
  - The Settings tab is one line, "Settings".
  - The panel scrolls when the tabs don't fit, and keeps the shown tab in view.
- The title bar keeps:
  - a panel button;
  - the profile chip;
  - the new-tab button;
  - the overview button;
  - the shown tab's name and folder, dimmed, on the area that drags the window;
  - the window controls.

  (v0.7) The `⌕` and `⋯` buttons follow the overview button at the far right, so the panel,
  collapsed or not, keeps its width.

  See [ADR-023](../decisions/ADR-023-window-layout-with-tabs-on-the-left.md).
- A divider between the panel and the document sets the panel's width, from 140 to 480 px. The
  width is kept for the profile.
  - Mouse: drag the divider; a double-click resets the width.
  - Keys, when the divider has focus: ←/→ change the width by 16 px, Home resets it, and Enter
    collapses or expands the panel.
  - Dragging the divider under 100 px collapses the panel.
- The panel button, Ctrl+Shift+B or Enter on the divider collapse the panel to a 32 px strip of
  markers, one per tab, and expand it again.
  - A marker shows the name's first letter and one mark.
  - The shown tab's marker is filled.
  - The tooltip, shown on hover and on keyboard focus, has the name, folder and indicators.
  - Collapsed, the tabs are still clicked, reached with ↑/↓ and dropped between.
  - Dragging the strip's edge out expands the panel again.
  - (v0.12, #121) The mouse resting on the strip for a moment (not on its edge), or a tab or files
    dragged over it, shows the panel at its width over the document, which doesn't move; it collapses
    again a moment after the pointer leaves. The panel stays collapsed in the window's state, and the
    keyboard works as before.
  - Ctrl+Shift+B says "Tab panel collapsed" or "expanded" in the status line; with the tabs on
    top it says it works only with tabs on the left.
  - The panel stays collapsed in this window until the window closes.
- Everything F3, F4 and F15 describe works in the list, with the insertion caret horizontal,
  between rows:
  - dropping files;
  - reordering;
  - dragging a tab to another window;
  - dropping a tab outside every window.

  Ctrl+Tab, Ctrl+1…9 and the move keys are unchanged. ↑/↓ and Home/End move between tabs when
  the list has focus.
- With the setting off, the tab bar is the same as in v0.3.

### F19 — Find in all tabs (v0.4)

- Ctrl+Shift+F (also in the palette) opens a list over the document, like search tabs (F16): a
  search field (v0.11: holding the text selected on one line in the shown tab) with a **Match case** toggle (Aa), then one group per tab with matches, headed by
  its name, folder and count ("plan.md — ~/docs · 3 matches"), listing its first 20 matches, each
  with its line number and the text around it on that line. Tabs whose file couldn't be read come
  last under **Not searched**, with the reason.
- It searches the **source text**, literally, from 2 characters; unsaved tabs as they are on
  screen. A count stops at 10,000 ("10000+"). Typing pauses 150 ms before searching; the status
  says "Searching…", then "6 matches in 3 tabs" or "No matches".
- ↑/↓ select, Home/End move the caret in the field. Enter on a match shows its tab with the find
  bar (F9) open on it, the query filled in and the focus in the field: in the source view on the
  match's line, in the reader on the match nearest that line. A JSON tree or a table shows its
  source first. Enter with nothing selected takes the first match. Esc closes the list and
  returns focus to the document.
- The rendered view can count differently from the source (Markdown marks, link targets, front
  matter), so the field's placeholder says "source text".
- Only this window's tabs, so one profile's. See
  [ADR-024](../decisions/ADR-024-find-in-all-tabs.md).

### F20 — Changes since you last looked (v0.6)

- Coming back to a tab marks what changed in its file since you left it; while a tab is shown,
  changes keep adding up against the version you found when you arrived. The first time a tab is
  shown in a window there is nothing to compare with, so nothing is marked.
- Rendered Markdown marks each block a change touched (the innermost one: a list item's
  paragraph, a table row); the source view marks lines. A mark is an amber bar beside the block
  (on the line number in the source view) and a light tint; where text was removed, a line above
  the block that followed it (below the last block, for text removed at the end). A screen reader
  hears "changed" or "text removed before this" on the block. A rendered diff marks its rows, as
  the source view marks lines (v0.12). Logs, the JSON tree and the table get no marks.
- The status bar says "3 changes" (counted in the view showing). F7 / Shift+F7 go to the next /
  previous mark, wrapping round, and the status says "Change 2 of 5" (or "No changes since you
  last looked"). **Clear change marks** (palette) takes what is shown as the new starting point.
- Edit mode shows no marks, and your own edits are never marked: leaving edit mode, like leaving
  the tab, starts again from what is shown. Reading the file in another encoding starts again too.
- When over half of a document of ten blocks or more changed, nothing is marked and the status bar
  says "Most of this document changed"; a file over 2 M characters says "Too large to mark
  changes" once it changes. See [ADR-030](../decisions/ADR-030-change-marks.md).
- (v0.12, #89) What you last saw of each file in a tab is kept per profile, so a restart, a renderer
  crash or moving the tab to another window keeps the marks, and a change made while galeo was closed
  is marked when the tab next shows. The first look at a file galeo never showed marks nothing.
- (v0.12, #89) **Compare with last commit** / **Compare with last look** (palette; the status bar's
  change count is a menu with both): against `HEAD`, marks show what changed since the last commit,
  and the status bar says "2 changes since last commit" (or "No changes since last commit"). The tab
  keeps the choice. Leaving the tab doesn't move that baseline; a new read compares again. Without git,
  outside a repository, for a file not in the last commit, or over 8 MB, the status bar says why
  ("Not in a git repository") and nothing is marked. See
  [ADR-040](../decisions/ADR-040-persistent-change-marks-and-git.md).

### F21 — Watch a folder (v0.8)

- `galeo --watch <dir>` or the palette's *Watch folder…* (a folder picker) makes the window watch a folder;
  one per window, *Stop watching* ends it, and it comes back with the window after a restart.
- A panel on the right lists the files created or changed there since, newest first: *new* or *changed*,
  the time and the subfolder. Click or Enter opens one (Ctrl+Enter: a new window); *Open all new*.
- (v0.12, #91, ADR-042) A Markdown entry with task items shows its tasks done of all ("3/5"), kept current.
  An entry you have opened shows a mark when it changed since you last read it, until you read it again;
  *Open all changed* opens those as tabs, each on its first change. A screen reader hears "3 of 5 tasks
  done" and "changed since you read it" with the entry's name.
- While the panel is closed, a folder button in the title bar shows how many entries aren't opened yet; the
  status bar says "Watching reports/ · 3 new". Ctrl+Shift+D toggles the panel.
- The full spec, states and limits: [watch-folder.md](watch-folder.md); access rules:
  [ADR-034](../decisions/ADR-034-watching-a-folder.md).

### F22 — Tab groups (design, v0.12; build later)

Decided with a clickable prototype (#81, owner, 2026-12-02): groups are made by hand, and **Group tabs
by folder** makes them from folders on request. Groups that regroup themselves as files open would
undo the reader's own edits, so there is one kind of group. Where groups live and the rules that keep
them consistent: [ADR-043](../decisions/ADR-043-tab-groups.md).

- **Making and editing.** A tab's right-click menu (or the palette, or Ctrl+Shift+G) has *Add to new
  group*, *Add to <group>* and *Remove from <group>*. A new group asks for its name in place. A group
  has a name and one of the eight profile accents, and its menu has *Collapse*/*Expand*, *Rename…*
  (F2, or a double-click on its label), the colours, *Ungroup* and *Close N tabs*.
- **Group tabs by folder** (tab or group menu, palette) groups the loose tabs once: one group per git
  repository top and its first folder (`acme / docs`; a file at the top joins `acme`), joining a
  group of the same name if there is one. Files outside any repository, and pinned tabs, stay loose.
  Afterwards they are ordinary groups.
- **In the bar** a group is a coloured label before its tabs, and its tabs carry its colour along
  their bottom edge; the tabs keep their look otherwise. **In the side panel** (F18) a group is a
  header row (colour, name, count, ▾) with its rows indented under a colour line; collapsed to
  markers, the colour line runs beside its markers.
- **Dragging** a tab between two tabs of a group, just after its label, or over the second half of
  its last tab adds it to the group; anywhere else, it leaves its group. While one of the window's own
  tabs is dragged, the group a drop at the caret would join is tinted in its colour (label and tabs;
  an outline in forced colours), so the ends of a group show which side a drop falls on. Dragging a group's label moves the whole group, in the window
  or to another one (F15); a single tab moved to another window leaves its group.
- **Collapsing** hides a group's tabs from the bar or the list; it doesn't hibernate them. Showing a
  hidden tab (Ctrl+Tab, Ctrl+1–9, search, a link) expands its group, and the shown tab never hides:
  collapsing its group shows the next tab.
- **Pinned tabs** stay first and are never in a group; pinning a grouped tab takes it out.
- **New tabs**: a tab opened from a link in a grouped tab joins that group; any other is loose.
- **Tab overview** (F17) shows cards under one heading per group. **Search tabs** (F16) names each
  row's group, and a group's name finds its tabs.
- **Sessions** keep each group's name, colour, collapsed state and tabs, and restore them.
- **Keyboard and screen readers.** A group's label (or header row) is one more stop among the tabs:
  Enter or Space collapses and expands it, F2 renames, Shift+F10 opens its menu; in the side panel
  ←/→ on the header collapse and expand. Each tab's name says its group ("auth.md, group API docs,
  1 of 2"), and collapsing or expanding says so in the status line.
- No setting: no depth and no root.

### F23 — Notes on what you read (v0.12)

Decided with a clickable prototype (#90, owner, 2026-12-03): a notes panel on the right, shown and hidden
at will, with noted blocks tinted in the document. Storage and following the file: ADR-041.

- **Adding.** *Add note* (Alt+N, the palette, the document's right-click menu) notes the selection, or
  the block at the caret (source view) or under the last click (rendered view). The panel opens with the new
  note's field focused: Enter saves, Shift+Enter adds a line, Esc cancels. Rendered and source views take
  notes; the JSON tree, the table and logs don't.
- **The panel** (*Toggle notes*, Ctrl+Shift+N, or the status bar's "2 notes") lists the tab's notes in
  document order: the line, the start of the quoted text, the note, and Edit and Remove. *Copy notes* and
  *Clear notes* sit at its top. It shares the right side with the outline and the watch panel, one at a
  time, and the window keeps whether it is open.
- **In the document** a noted block is tinted, and a screen reader hears "has a note". Choosing a note in the
  panel scrolls to its block; with the panel open, clicking a tinted block marks its note in the panel.
- **Copy notes** puts the tab's notes on the clipboard as Markdown: "Notes on `<path>`", then a numbered
  item per note with its line, the quoted text as a quote, and the note. The status bar says "Copied 3 notes".
- **Following the file.** Notes survive a restart. When the file changes, a note stays with its text, moves to
  it if the text moved, and otherwise shows "Text no longer in the file" in the panel. It is then untinted,
  and copied with that remark.
- **Keyboard and screen readers.** The panel is a list: ↑/↓ move between notes, Enter goes to the note's block,
  E edits it and Delete removes it. Each item reads "Note on line 6: <note>". *Clear notes* asks with a
  second press ("Clear 3 notes?").
- **Status line.** "Copied 3 notes", "Cleared the notes"; *Add note* with nothing to note says "Select
  text or click a block, then add a note", and in a JSON tree, a table or a diff, "Notes work in the
  rendered and source views".

## 4. States

### Window-level

| State | What the user sees |
|---|---|
| **Empty window** (no tabs) | Centered: "Drop files here · Ctrl+P to open · Recent" with the 8 most recent files of the profile |
| **Settings file invalid** | A hand edit broke `settings.json`, `profile.json` or a session file | Non-modal notice naming the file (and line, when known): "Your file was left untouched; using the last valid settings". Actions: Open file · Dismiss |
| **Starting** | Window appears with tab bar immediately; active tab paints first; others stay hibernated |
| **Sandbox unavailable** (app-level, at startup) | Chromium's sandbox can't start (e.g. the AppImage on Ubuntu 24.04+) | A small error window naming the detected cause and the fix (on Ubuntu 24.04+: install the `.deb`). Actions: **Quit** (default) · Run without sandbox (states the risk: a malicious document could then act with your user's full permissions; applies to this launch only) |
| **Crash loop** | The window's renderer crashed 3 times within a minute | Instead of its tabs: "This window's viewer kept crashing" — galeo stopped reloading it; the tabs are kept. Actions: **Try again** (default; the tabs come back, the one being rendered marked crashed) · Close window. If even this message crashes, the window stays down |
| **Running unsandboxed** (app-level, persistent) | Started with `--no-sandbox` or "Run without sandbox" | Every window: a warning badge "Unsandboxed" in the status bar (icon + text; its tooltip explains the risk and how to go back: restart without the flag, or install the `.deb`) and " · unsandboxed" in the window title. Not dismissable |

### Document-level

| State | When | What the user sees | Actions |
|---|---|---|---|
| **Loading** | Render takes > 150 ms | Skeleton lines in the reading column (no spinner) | Past 5 s: a quiet **Cancel** under them (ADR-020) |
| **Rendering cancelled** (v0.3) | The reader pressed Cancel; the worker was restarted | Source view + banner "Rendering cancelled — showing source" | Render anyway (Markdown) · Show as table (CSV/TSV) · Try again (JSON) |
| **Loaded** | Normal | Rendered/source content | — |
| **Empty file** | 0 bytes | Muted "This file is empty" + path; auto-updates when content arrives | — |
| **Missing** | Path gone (deleted, renamed, not yet created) | Path, "File not found", last-seen time; tab label struck | Close tab · Reveal folder · Retries automatically |
| **No permission** | EACCES | "galeo can't read this file (permission denied)" | Close tab |
| **Can't display** | Binary / unsupported | "This looks like a binary file" + size + type | Open with default app (native menu; **not offered** for executables or launchers: `.desktop`, `.sh`, `.run`, AppImage, Java and Flatpak apps, executable bit, or a symlink to one; on macOS and Windows only for known document types: images, PDF, office documents without macros, audio and video, and the text formats galeo reads, ADR-028) · Reveal in Files |
| **Too large to render** | Markdown > threshold (5 MB); (v0.3) JSON or CSV over its limit; (v0.12) a diff over 20 MB or 500,000 lines | Source view + banner "Large file shown as source" | Render anyway (Markdown) · Show as table (CSV/TSV, up to the 256 MB read cap; ADR-020) |
| **Not valid JSON** (v0.3) | `.json` that doesn't parse | Source view + banner "Not valid JSON: line L, column C"; cursor at the error | Edit (Ctrl+E) |
| **Rows not shown** (v0.3) | CSV/TSV with more rows than the table shows | Table + notice "Showing N of M rows" | Show source (Ctrl+U) |
| **Unknown encoding** | Invalid UTF-8, detection unsure | Content shown with replacement chars + banner naming the guessed encoding | Reopen with encoding… |
| **Partial render error** | E.g. Mermaid/KaTeX syntax error or over-limit diagram | Only the failing block shows an inline error box with the message and its source; rest renders | — |
| **Too slow to render** | Parse exceeded its budget (2 s; a CSV/TSV table 30 s, ADR-020); the worker was restarted | Source view + banner "Too slow to render — showing source" | Render anyway, or Show as table for CSV/TSV (waits up to 60 s) |
| **Crashed** | This tab was rendering when the window's renderer crashed | Tab shows `⚠`; panel "This document crashed the viewer and won't be rendered automatically" | Try again · Open as source |
| **Remote content blocked** | Remote image/iframe in Markdown | Placeholder with host name | Copy URL |

## 5. Keyboard map

Principles: Chrome-compatible where an equivalent exists; avoid Super-based and Ctrl+Alt
combinations (GNOME uses them for workspaces, terminal and the shell); every shortcut is also a
command in the palette. **Capability commands** are listed in the palette but never granted by
it (ADR-004): "Toggle edit mode" shows the hint *Press Ctrl+E*; "Open with default app" opens
the native menu on the active tab.

| Action | Shortcut | Notes |
|---|---|---|
| Quick open | Ctrl+P | Overrides print (print is not in v0.1) |
| Open file… (v0.12) | Ctrl+O | The system's file chooser; with Vim keys in edit mode, galeo takes Ctrl+O, not Vim |
| Fill in the highlighted path (quick open) | Tab | F8; the row's fill icon with the mouse |
| Command palette | Ctrl+Shift+P | |
| Find / next / previous | Ctrl+F / Enter, F3 / Shift+Enter, Shift+F3 | |
| Add note / Toggle notes / Copy notes (v0.12) | Alt+N / Ctrl+Shift+N / palette | F23, ADR-041; Alt+N as Alt+Z, since Ctrl+Alt is the desktop's on Linux and AltGr on Windows |
| Go to line… (v0.12) | Ctrl+G (macOS too: Control+G, as Cmd+G is find next) | A field in the find bar's place; source, rendered (the block holding the line), diff and table views |
| Toggle source view | Ctrl+U | Chrome's view-source key |
| Toggle wrap | Alt+Z | Source and log views |
| Toggle outline | Ctrl+Shift+O | |
| Toggle watched folder panel (v0.8) | Ctrl+Shift+D | While watching a folder (F21) |
| Follow end (logs) | End | Scroll up to leave |
| Reload from disk | F5 / Ctrl+R | (v0.10) With Vim keys, Ctrl+R in normal and visual mode is Vim's redo |
| Back / forward | Alt+← / Alt+→ | Per-tab history |
| New window | Ctrl+N | Same profile |
| Close tab / window | Ctrl+W / Ctrl+Shift+W | |
| Reopen closed tab/window | Ctrl+Shift+T | |
| Next / previous tab | Ctrl+Tab / Ctrl+Shift+Tab, Ctrl+PgDn / Ctrl+PgUp | |
| Go to tab 1…8 / last | Ctrl+1…8 / Ctrl+9 | |
| Move tab left / right | Ctrl+Shift+PgUp / Ctrl+Shift+PgDn | |
| Profile menu | Ctrl+Shift+M | |
| Settings | Ctrl+, | |
| Zoom in / out / reset | Ctrl++ (or Ctrl+=) / Ctrl+- / Ctrl+0; Ctrl+wheel up / down | Per tab; scales the document, not the app. + counts with or without Shift, so it works on every layout. The wheel zooms one step per notch, wherever the pointer is; in the viewer it zooms the viewer |
| Full screen | F11 | |
| Quit | Ctrl+Shift+Q | Ctrl+Q not bound (avoid accidental quit) |
| Edit mode (v0.2) | Ctrl+E | |
| Save (v0.2) | Ctrl+S | |
| Split view (v0.2; CSV/TSV v0.3) | Ctrl+\ | Source left, rendered right; edit mode keeps it; Ctrl+U leaves it |
| Find & replace (v0.2) | Ctrl+H | Edit mode; (v0.11) while reading it turns edit mode on first (ADR-038) |
| Next / previous change (v0.6) | F7 / Shift+F7 | Change marks (F20); *Clear change marks* is in the palette |
| Compare with last commit / last look (v0.12) | palette; the status bar's change count | F20, ADR-040 |
| Add the next match / every match as cursors (v0.2) | Ctrl+D / Ctrl+Shift+L | Edit mode |
| Add a cursor above / below (v0.2) | Shift+Alt+↑ / Shift+Alt+↓ | Edit mode. Ctrl+Alt+↑/↓ is GNOME's (workspaces); these keys were CodeMirror's copy line up/down, which is left out |
| Add a cursor / a column of cursors (v0.2) | Ctrl+click / Alt+drag | Edit mode; Esc goes back to one cursor. (v0.13) On a link's target Ctrl+click follows it instead (F11) |
| Follow a link in the source (v0.13) | Ctrl+click | Source view and edit mode, on the link's target (F11) |
| Indent / un-indent (v0.6) | Tab / Shift+Tab | Edit mode only (reading, Tab moves the focus). Tab adds the file's indent at the cursor (a tab, or its 2- or 4-space step, 2 when nothing is indented yet), or one level on every selected line |
| Leave the editor with the keyboard (v0.6) | Esc then Tab; Ctrl+M (Control+M on macOS: CodeMirror's Shift+Option+M types a character there) | Edit mode (WCAG 2.1.2). Esc gives Tab back to the focus for 2 s; Ctrl+M switches Tab between indenting and moving the focus until pressed again. With the find bar open the first Esc closes it. The editor's description says so to screen readers |
| Widen / narrow / reset reader width (v0.3) | Alt++ or Alt+= / Alt+- / Alt+0 | Per tab, like zoom (Ctrl); 8 ch steps, 40–200 ch; rendered Markdown and text only |
| Full width (v0.3) | palette | Toggles back to the setting |
| Move tab to new window / to window… (v0.3) | palette | F15; (v0.7) also the tab's right-click menu |
| Pin or unpin tab (v0.7) | palette | F4; also the tab's right-click menu |
| Group tab… (v0.12) | Ctrl+Shift+G | F22: Add to new group, Add to group, Remove from group, for the shown tab; also the tab's right-click menu |
| Copy as rich text, Export to PDF… (v0.7) | palette | Rendered Markdown; also the document's menu |
| Show rendered / source / split view, Toggle follow (logs) (v0.7) | palette | The status bar's view menu and Follow toggle (F10) |
| Expand all nodes / Collapse all nodes / Copy JSON path (v0.3) | palette | JSON tree, F14 |
| Table separator: … / First row is a header / Reset table options / Show as table (v0.3) | palette; also the status bar's Table options | Tables, F14, ADR-021 |
| Search tabs (v0.4) | Ctrl+Shift+A | F16; Chrome's key |
| Tab overview (v0.4) | Ctrl+Shift+E | F17 |
| Collapse / expand the side tab panel (v0.4) | Ctrl+Shift+B | F18; only with tabs on the left |
| Find in all tabs (v0.4) | Ctrl+Shift+F | F19 |
| Fold / unfold the block at the cursor (v0.3) | Ctrl+Shift+[ / Ctrl+Shift+] (macOS: Cmd+Alt+[ / Cmd+Alt+]) | Source view of a highlighted file; also the gutter markers. CodeMirror's fold-all keys are Ctrl+Alt, the desktop's, so they are left out |

On macOS previews, Ctrl maps to Cmd (Electron `CmdOrCtrl`), except Ctrl+Tab and Ctrl+Shift+Tab,
and platform conventions apply (Cmd+Q quits, Cmd+, opens settings, Cmd+arrows in the table). Shortcuts are customisable in a later release; v0.1 ships
this map only.

## 6. Theming and typography

- **Theme modes**: Light, Dark, Follow system (default; tracks GNOME's dark-style preference
  live). Per-profile override allowed: each window follows its own profile's mode, so two
  profiles can sit side by side in different modes. Native menus and dialogs follow the desktop.
- **Profile accent**: a colour chip at the tab bar's left edge and the shown tab's top line (the side panel row's left edge).
  Accent is never the only cue (the profile name is always shown). It is one of 8 presets, each
  checked to stand out 3:1 on the tab bar in light and dark; a colour hand-edited into
  `profile.json` is used as it is.
- **Reading defaults** (overridable per profile): body 17 px, line-height 1.6, measure ~72ch
  centred (v0.3: widened, narrowed or made full width per tab while reading, like zoom; a tab
  left at the setting follows it when it changes), paragraph spacing ≥ 1em, proportional font for prose, monospace for code at 0.9em,
  modular heading scale; fonts vendored in the app (no web fonts), system font as fallback.
- **Code**: syntax themes follow light/dark (`github-light` / `github-dark` by default, matching
  the article preview's target site). Line numbers optional in code blocks; (v0.7) a Copy button at a
  rendered code block's corner, on hover and on keyboard focus, copies its code ("Copied" in the
  status); *Copy as rich text* (palette, the document's menu) puts the rendered Markdown document on
  the clipboard as HTML, without galeo's buttons, with its plain text. *Export to PDF…* (palette, the
  document's menu) saves a rendered Markdown document as a PDF where you choose: the document alone,
  no bars, always in the light theme (diagrams drawn light), A4 (Letter in the US and Canada), text
  at 10.5 pt across the page's width, wide tables, images and diagrams fitted to it, code
  wrapped, and code, tables and diagrams kept whole on a page where they fit.
- **Custom CSS**: a global `custom.css` and one per profile, applied in that order after the
  bundled theme; changes apply live to every open tab when the file is saved (hand edits to
  `settings.json` and `profile.json` apply live too). galeo documents a small set of
  stable CSS variables and class names as the theming contract (PRD Open Question 2;
  first version: [document-styling.md](document-styling.md)). v0.1 edits
  custom CSS in the user's external editor ("Open custom CSS" in Settings).
- **Settings tab (v0.1 scope)**: theme mode, accent colour, prose font, code font, font size,
  measure, status bar visibility, quick-open exclusions, open-custom-CSS buttons. v0.3 turns the
  font fields into pickers (the bundled fonts first, then the installed families, monospace only
  for code, each with a preview line; any name can still be typed), gives the measure presets
  (Narrow 60, Normal 72, Wide 100, Full width) besides a custom value, and adds an "About galeo"
  row showing the version. v0.4 adds, under Window, where the tabs go (Top / Left) and the side
  panel's width (F18). v0.10 adds Editing, with Vim keys and Spell check (F12). A switch at the
  top says where changes go: this profile, or all profiles. Each setting shows whether its value
  is the default, all profiles' or this profile's own, with "reset to global" for the last. A
  change to a file left invalid by a hand edit is refused and names the file. The AppImage adds
  "Install command-line launcher" (`galeo` in `~/.local/bin`, and a desktop entry for that AppImage
  with its icon). It installs nothing while the galeo package is installed: that one already
  provides `galeo`, and a user entry with the same id would hide it. The macOS and Windows previews
  (v0.5) add it too, for the command only: `~/.local/bin/galeo` on macOS (the hint says to add that
  folder to `PATH`; it refuses while the app runs from its disk image or Downloads), and `galeo.cmd`
  in `%LOCALAPPDATA%\Microsoft\WindowsApps` on Windows. Beside it, "Uninstall
  command-line launcher" (v0.4) removes what it wrote and says what it removed, and names any file
  it kept because galeo didn't write it. (v0.7, Linux) "Profile launcher" adds or removes this
  profile's own entry in the applications (F5); (v0.9, #40) on Windows its buttons add or remove a
  "galeo · <profile>" Start menu shortcut, and on macOS the section says the Dock menu lists every
  profile under "New window in".

## 7. Accessibility (target: WCAG 2.2 AA)

- **Semantic structure**: rendered documents keep real HTML semantics (headings, lists, tables
  with header cells, `<figure>`/`alt` for images; a Mermaid diagram is a figure named by its title
  or "Diagram", holding the drawing as an image of that name and an Expand button, with the
  source available via the source view; a diagram wider than the column scrolls sideways and
  takes keyboard focus while it does).
- **Tabs**: ARIA `tablist`/`tab`/`tabpanel`; ←/→ move between tabs when the tab bar has focus,
  Enter/Space activates, Delete closes; indicators exposed as text in the accessible name
  ("plan.md, unsaved changes").
- **Overlays** (quick open, palette, find, dialogs): dialogs trap focus and restore it to the
  document on close; quick open/palette use the combobox + listbox pattern with
  `aria-activedescendant`; Esc always closes.
- **Focus**: visible `:focus-visible` rings in every theme (1 px, 3:1 on every background they meet); F6 cycles focus between tab bar,
  document and status bar; the document area is focusable so keyboard scrolling works
  immediately after opening.
- **Announcements** (`aria-live="polite"`): find results ("3 of 12"), file reloaded, file missing,
  saved (v0.2). Errors in dialogs use `assertive`.
- **Contrast**: bundled themes and accent presets meet 4.5:1 for text and 3:1 for UI components
  and focus rings; log-level colours also carry text badges, and the coloured parts of log lines
  and JSON tree rows keep their text, so colour is never the only cue (v0.4).
- **Zoom and motion**: 200% zoom keeps the reading column without horizontal scroll (code blocks
  scroll internally); honour `prefers-reduced-motion` (no animated tab transitions or reload
  pulses).
- **Validation**: axe-core checks in the e2e suite on each view; manual keyboard-only pass and an
  Orca screen-reader pass on GNOME before each release.

## 8. Open UX questions

Each is decided when the feature that needs it is built.

- [ ] Which dropped file becomes active when dropping many (current spec: the first) — decide with drag and drop.
- [x] Tab overflow with many tabs: tabs shrink to a minimum width, then the strip scrolls, keeping the
      shown tab in view; a grip at the bar's end always drags the window (decided with the tab bar,
      2026-09-28). While the tabs overflow, `‹` `›` buttons at the strip's ends scroll it, and the mouse
      wheel over the strip scrolls it sideways, never switching tabs (owner, 2026-10-06). The buttons are
      for the mouse; the keyboard has Ctrl+Tab and Ctrl+1–9. (v0.12, #120) A tab dragged and held near
      either end of the strip (or of the side panel's list) scrolls it that way, faster nearer the end
      and the longer it is held, and the caret follows: the wheel gets no events during a drag on Linux.
- [x] Profile accent palette: 8 fixed presets, each 3:1 on the tab bar in both schemes; no free picker
      (decided with profiles, 2026-09-29).
- [x] `.txt` default view: reader, with Ctrl+U for the monospace source (decided with the text/log views, 2026-09-27).
- [x] Zoom per tab: it scales the tab's document only, and the status bar shows it when not 100%
      (owner, 2026-09-28).
- [x] Reader width while reading: per tab like zoom, shown in the status bar only when it differs
      from the setting (owner, 2026-10-15).
- [x] A tab dropped on another profile's window moves into that profile; tabs with unsaved
      changes may move, without their undo history (owner, 2026-10-15).
- [x] Keys for the reader width commands: Alt++ / Alt+= widen, Alt+- narrow, Alt+0 reset, as zoom
      has Ctrl; Full width from the palette only (owner, 2026-10-17).
- [x] Limits for the JSON tree and the CSV table, and how `.jsonl` opens; no outline for source code
      in v0.3 ([ADR-018](../decisions/ADR-018-rich-views-and-the-format-descriptor.md), owner, 2026-10-15).
- [x] Search tabs and the tab overview are two surfaces: a list for finding (it reads well with a
      screen reader), a grid for seeing and rearranging (owner, 2026-10-21).
- [x] Tab overview cards show the name, folder, kind of file and indicators, with no excerpts and
      no pictures of the page (owner, 2026-10-21).
- [x] Tabs on the left is a per-profile setting, like the theme, and so is the panel's width;
      hiding the panel lasts for the window (owner, 2026-10-21).
- [x] Find in all tabs: v0.4 builds it, on Ctrl+Shift+F, searching the source text in main
      (owner, 2026-10-22; [ADR-024](../decisions/ADR-024-find-in-all-tabs.md)).
