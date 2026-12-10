# Tabs, windows and sessions

Tabs and windows work like a browser's: Ctrl+Tab to cycle, Ctrl+W to close, Ctrl+Shift+T to
reopen what you closed last, Ctrl+N for a new window. Drag a tab to move it; held near either end
of a tab bar too full to show every tab, it scrolls the bar. The ⌕ and ⋯ buttons at the end of the bar open tab
search and the command palette.

## Finding a tab

- **Search tabs** (Ctrl+Shift+A) searches the window's open tabs
  and its last 25 closed ones by name or folder: Enter shows an open tab, or brings a closed one back
  where it was.
- **Tab overview** (Ctrl+Shift+E, or ▦ at the end of the tab bar) shows the window's tabs as a grid of
  cards, each with its folder, format and marks: the arrows move between them, Enter shows one, Delete
  closes it, and Ctrl+Shift+PgUp/PgDn or a drag moves it.

## Find in all tabs

Ctrl+Shift+F finds text in all the
window's tabs (starting from the text selected on one line), unsaved ones as they are on screen: each tab with matches lists its first ones with
their line, and Enter shows that tab with its find bar on the match. It searches the files' source
text, so a rendered page can count differently.

![Find in all tabs, listing matches in several open files](../../site/screenshots/find-all.png)

## The tab menu and pinned tabs

Right-click a tab or its card in the overview (or press Shift+F10 on a tab) for its menu: close it,
close every other tab but the pinned ones (*Close others*; unsaved ones ask first), reopen the last
closed tab, move it to a new window or another one, copy its path, reveal it in Files, or pin it. Pinned tabs stay
first, show a pin, stay loaded (unless memory runs short), and stay pinned after a restart; *Pin or
unpin tab* in the palette does the same for the shown tab. The profile menu also opens a new window
and Settings.

## Tab groups

Tabs can be put in groups. Ctrl+Shift+G (*Group tab…* in the palette), or a tab's menu, offers *Add to
new group*, which asks for the group's name beside the tab, *Add to group* for the window's other
groups, and *Remove from* its own. A group has a name and a colour: in the bar its label stands before
its tabs, which carry its colour along their bottom edge; in the side panel it is a header row, with its
tabs indented under a line of its colour. Click its label, or press Enter or Space on it, to collapse
the group: its tabs hide but stay open, and showing one of them (Ctrl+1–9, tab search, a link)
expands the group again. Collapsing the group of the tab on show shows the next tab first. F2, or a
double-click on the label, renames it; in the side panel ← and → collapse and expand it. The label's menu
(right-click, or Shift+F10) also changes the colour, ungroups the tabs, or closes them all. Pinned tabs
are never in a group: pinning a tab takes it out. A tab opened from a link in a grouped tab joins that
group; any other new tab stays out of groups. Groups come back with the session.

*Group tabs by folder*, in the palette, a tab's menu or a group's menu, groups the window's loose tabs
once: each file joins the group of its git repository's folder and the first folder below it (`acme /
docs`), or `acme` for a file at the repository's top, and a group already of that name takes it in.
Files outside a repository, pinned tabs and tabs already in a group stay as they are. The groups it makes
are ordinary groups; nothing regroups later.

Dragging works with groups too. While you drag a tab, the group it would join is tinted in its colour:
a tab dropped just after a group's label, between two of its tabs, or over the second half of its last
tab joins the group. With nothing tinted, just before a label or past a group's last tab, it lands
outside every group. Drag a
group's label to move the whole group, within the window or onto another window, where it keeps its
name, colour and collapsed state; dropped outside every galeo window, it gets a window of its own. A
single tab moved to another window leaves its group. The tab overview shows each group's cards under its
name, and tab search names each open tab's group and finds tabs by it.

## Tabs on the left

A profile can put its tabs on the left instead (Settings → **Window** → Tabs: Left, or *Put tabs on the left*
in the palette): one row per tab, with its folder underneath, and the shown tab's name in the title
bar. Drag the divider to set the panel's width (140 to 480 px, kept for the profile; a double-click
resets it). ◧ in the title bar, or Ctrl+Shift+B, collapses the panel to a strip of letters that still
switches tabs, and expands it again; so does dragging the divider to the edge and back. Collapsed,
rest the mouse on the strip (or drag a tab or files over it) to see the full list over the document
until the mouse leaves. Everything
the tab bar does works in the list: ↑/↓ between tabs, dragging to reorder, dropping files between
rows, and dragging a tab to another window or out to a new one.

![Tabs on the left, with the command palette open](../../site/screenshots/tabs-left-palette.png)

## Sessions

Closing a profile's last window, or quitting
(Ctrl+Shift+Q, Cmd+Q on macOS), keeps its session: next time its windows and tabs come back where you left them.
"Restore previous session" (palette or profile menu) goes back to one of the last three.

## Moving tabs between windows

To move a tab to another window, drag it onto that window's tab bar, anywhere on it, even a window
with no tabs. Drop it anywhere outside galeo's windows, on the desktop or another application, to give it a
window of its own; the window it left
keeps its other tabs. Esc with the pointer outside the window does the same, so drag the tab back if
you didn't mean to. A tab keeps its history, view, zoom, reader width, edit mode and unsaved changes
(not their undo history). Moved into another profile's window, it becomes part of that profile's
session. The window a last tab leaves closes. From the keyboard, the palette has *Move tab to new
window* and *Move tab to window…*. The Settings tab stays in its window.
