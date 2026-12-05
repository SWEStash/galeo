# ADR-043 — Tab groups

- Status: Accepted
- Date: 2026-12-05
- Deciders: project owner
- Builds on: [ADR-002](ADR-002-window-and-tab-model.md) (main owns which tabs exist, their order and their
  window), [ADR-005](ADR-005-profiles-and-session-persistence.md) (sessions),
  [ADR-019](ADR-019-moving-tabs-between-windows.md) (moving tabs is a record transfer),
  [ADR-023](ADR-023-window-layout-with-tabs-on-the-left.md) (the side panel; its revisit trigger "grouped or
  tree tabs are asked for" fires). Supersedes nothing.

## Context

Issues #130, #131 and #132 build tab groups as [ux F22](../design/ux.md#f22--tab-groups-design-v012-build-later)
designs them. The reader makes groups by hand, or once with *Group tabs by folder*. A group has a name, one of the
eight accents and a collapsed state. It shows in the bar and in the side panel, moves by drag (also to another
window), shows in the tab overview and in tab search, and is kept with the session.

The UX is decided. What isn't decided is where groups live and how they stay consistent with the tab order,
pins, links, drags, transfers, reopening closed tabs and the session. ADR-002 split ownership: main owns tab
existence, order and window membership; the page owns presentation. Being in a group, and where a group sits,
is a matter of membership and order.

## Options

1. **In main's tab registry: each tab names its group, and each window lists its groups** (recommended). A tab
   record gains `group?: id`, the way it already carries `pinned`. Each window keeps an ordered list of groups
   `{ id, name, color, collapsed }`. The registry keeps one invariant, as it keeps the pinned block first: a
   group's tabs are next to each other. Every existing operation (open, move, transfer, close, reopen, pin,
   restore) keeps that invariant in one place, and the snapshot carries the groups to the page.
2. **A tree in the registry: a window's order holds tabs and groups, and each group holds its tabs.** It makes
   the "next to each other" rule hold by construction. Rejected: every operation that indexes the flat order
   would need rewriting (moves, transfers, Ctrl+1–9, the closed-tab positions, crash recovery, the session),
   for an invariant the flat order already keeps for pins.
3. **In the page, kept in a store of its own.** Rejected: links opened in main, transfers to another window
   and the session all need to know a tab's group. Main and the page would then disagree, the drift ADR-002
   was set up to prevent.

## Decision

Option 1.

1. **Model.** A window has an ordered list of groups, each with an id (random, as tab ids are), a name (1–60
   characters, trimmed), an accent from `ACCENTS`, kept by its name (`Blue`…), and whether it is collapsed. A
   tab has at most one group. Pinned tabs and the settings tab are never in a group. The window's order is the
   pinned block, then loose tabs and groups, with each group's tabs next to each other. A group with no tabs
   is gone.
2. **Operations keep the invariant.** Main checks each request and refuses any that would break it:
   - *Add to new group* and *Add to <group>* move the tab to the group's end. *Remove* moves it just after
     the group.
   - A move (a drag) says which group the tab ends up in, and the registry places it inside that group or
     outside every group.
   - Opening from a link in a grouped tab puts the new tab right after the source, in its group. Any other
     opening never splits a group: a tab that would land inside one goes just after it, loose.
   - Pinning takes a tab out of its group. Closing keeps the group in the closed tab's record. Reopening puts
     the tab back in its group if the group still exists and the tab's place is beside it; otherwise it
     comes back loose.
3. **Collapse is kept by main and enforced by main.** The page asks to collapse or expand a group. Activating a
   tab in a collapsed group expands that group, so the shown tab never hides. The page applies the same rule
   locally at once (ADR-002: activation never waits on IPC). Before it asks to collapse the shown tab's group,
   it shows the next visible tab. Collapsing hides tabs from the bar and the list; it doesn't hibernate them.
4. **Other windows.** A single tab moved to another window leaves its group (ADR-019's transfer, unchanged).
   Moving a group transfers the group and all its tabs together, keeping their ids, their order, the group's
   name, colour and collapsed state. Like a tab transfer, it is claimed once, on input.
5. **Group tabs by folder** runs in main, once, on request. For each loose, unpinned file tab, it walks up from
   the file to the nearest folder holding `.git` (a folder or a file; no git process runs), at most 40 levels.
   The group's name is the repository folder's name and the first folder below it (`acme / docs`); a file at
   the top goes into `acme`. If the window already has a group of that name, the tab joins it; otherwise a
   new group gets the next accent in turn. Files outside a repository stay loose. The result is ordinary
   groups.
6. **Session v5.** A window's state gains `groups: { name, color, collapsed? }[]`, and a tab's state gains
   `group?: <index into groups>`. Ids aren't stored, as tab ids aren't. Migration 4 → 5 reads the file as it
   is. Restoring drops groups with no tabs and puts each group's tabs next to each other in their saved order.
7. **The page** gets each window's groups and each tab's group in the snapshot, and draws them as F22 says.
   New channels change groups: make, add, remove, rename, recolour, collapse, ungroup, group by folder and
   transfer a group. Each change, like the existing tab channels, is a renderer request that main checks.
   Closing a group's tabs uses the existing close for each tab.

## Consequences

- Groups reuse the pinned-block pattern: the registry's tests cover the invariant once, across every
  operation, rather than in each feature.
- The session file now holds names the reader typed. They are plain text the page shows as text, kept with
  the paths and view state that SR-16 already covers; there is no new store and nothing new reaches the
  network.
- *Group tabs by folder* reads the folders above open files to find `.git`; it reads nothing inside them.
- Tab overview (F17) and tab search (F16) read groups from the same snapshot; there is no new data.

## Revisit triggers

- Readers want groups to regroup themselves as files open (rejected in F22 for undoing the reader's edits).
- Nested groups, or one tab in several groups, are asked for: that would need the tree of option 2.
- Groups shared across windows, or saved and reopened apart from a session.
