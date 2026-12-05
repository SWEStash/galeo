# ADR-042 — Task counts and changes since you read, in the watch panel

- Status: Accepted
- Date: 2026-12-05
- Deciders: project owner
- Supersedes: [ADR-034](ADR-034-watching-a-folder.md) point 2's "reads no file content for the list", for
  Markdown entries only. The rest of ADR-034 stands.
- Builds on: [ADR-040](ADR-040-persistent-change-marks-and-git.md) (the text last seen of each file in a tab,
  SR-18), [ADR-004](ADR-004-security-and-zero-network.md) (parsing runs in main's task worker, never on its own
  thread).

## Context

Issue #91: agents write sets of linked files (a plan, a task list, notes per step) into a folder the reader
watches. The watch panel says only *new* or *changed*: not how far a task list has got, nor which files
changed since the reader last read them. The issue asks for:

- each Markdown entry's tasks done of all, as the status bar counts them, kept current;
- for an entry the reader has opened, whether it changed since they last read it, by change marks'
  notion of last read (ADR-040);
- *Open all changed*, opening each as a tab on its first change;
- both announced by a screen reader.

ADR-034 kept main from reading watched files' content: "galeo still reads only what the user opens". A
task count can't be had without reading the file.

## Options: task counts

1. **Main reads each Markdown entry and counts its tasks** (recommended). On each change that lists or
   updates a Markdown entry, main reads it (at most 1 MB) and counts its task items in the task worker. The
   worker uses the parser and sanitizer the page renders with (`references`, which already finds each task
   item's line), so the panel's count is the status bar's. Only the two numbers reach the page.
2. **Counts only for files the reader has opened.** No new reading, since main already read them. Rejected:
   the files the issue is about are the new ones an agent just wrote, which nobody has opened yet.
3. **A line regex in main (`- [ ]`, `- [x]`), no parse.** Rejected: it counts boxes inside code blocks and
   quotes that the page doesn't, so the panel and the status bar would disagree.

## Options: changed since you read it

1. **Compare the file's text with its last-seen record** (recommended). For an entry that is opened and has a
   record (ADR-040), main compares the text it just read with the record. Equal means read, different means
   changed. If the file's modification time is older than when the record was written, it is read without
   comparing.
2. **Modification time against the record's time, alone.** Cheaper, but a save that changes nothing (an
   editor's touch, `git checkout`) would show as changed. Rejected.
3. **A per-window "read" flag, set when the tab is shown.** It wouldn't survive a restart, and it would
   duplicate the notion of last read that change marks already keep. Rejected.

## Decision

Counts option 1, changes option 1.

1. **What main reads.** Markdown and MDX entries of the watch list only (at most 200 per window), up to
   1 MB each, when an entry is listed or changes (the coalesced events of ADR-034), and the entry's
   last-seen record if it has one. A larger file, or one that can't be read, shows no count. Nothing read is
   kept beyond the entry's two numbers and one flag, and nothing else is written.
2. **Counting.** The task worker parses the text as the page does and returns the task items, done and in
   all (`references` gains the done count). A file with no task items shows none.
3. **What the page gets.** Per entry, besides ADR-034's fields: `tasks: { done, total } | null` and
   `unread: boolean`. `unread` is true for an opened entry whose text differs from what the reader last saw,
   and false otherwise, including for an entry with no record. No text and no path reach the page.
4. **When `unread` clears.** When the reader has seen the new text: the tab's change marks write the record
   (ADR-040), and main then recomputes the entry.
5. **The panel.** An entry shows "3/5" after its name (as the status bar's count does) and a mark for
   changed since read. Its name for a screen reader adds "3 of 5 tasks done" and "changed since you read it".
   *Open all changed* (palette, and the panel's menu) opens every unread entry as a tab. Each new tab lands on
   its first change mark; a tab already open is shown, where it was.
6. **Limits.** At most 4 reads at a time per window, and reads past 1 s are dropped (no count). Polling
   (ADR-034 point 4) recounts only entries whose size or time changed.

## Consequences

- Main reads the content of Markdown files the reader hasn't opened, within the folder the reader granted.
  They are parsed in the task worker, and only counts leave it. The threat model's B4 (local files) notes
  this; no new data is kept at rest.
- A burst of agent writes costs one read and one parse per coalesced change, per Markdown entry: bounded by
  the list's 200 entries and the limits above.
- *Unread* depends on ADR-040's records: an entry whose tab was closed for good, and its record swept, shows
  no changed state, as a file never read doesn't.

## Revisit triggers

- Counts for other formats (YAML or JSON checklists).
- Readers want *unread* for files read in another profile or window.
- A watched folder with many large Markdown files makes counting noticeably slow.
