# ADR-041 — Notes on what you read

- Status: Accepted
- Date: 2026-12-05
- Deciders: project owner
- Builds on: [ADR-040](ADR-040-persistent-change-marks-and-git.md) (per-profile records of files in tabs,
  SR-18), [ADR-034](ADR-034-watching-a-folder.md) (a panel on the right),
  [ADR-003](ADR-003-rendering-pipeline-and-format-registry.md) (blocks carry their source lines).
  Supersedes nothing.

## Context

Issue #90: reading an agent's plan ends in feedback ("step 3 is wrong"), which the reader now copies by hand.
galeo collects notes on blocks or selections and copies them as one Markdown block to paste into the agent.
Nothing is written to the document and nothing is sent anywhere. The owner picked the layout from a clickable
prototype (2026-12-03): a **notes panel** on the right that can be shown and hidden, with noted blocks tinted
in the document.

The issue also asks that notes survive a restart and follow live reload. A note holds the text it is about,
so keeping notes means keeping document text at rest. SR-16 says sessions never hold document content, and
ADR-040 (SR-18) is the one place that keeps it.

## Options: where notes are kept

1. **In `session.json`, with the tab.** Rejected: it would put document text in the session against SR-16,
   and the session is rewritten whole on every change.
2. **Per profile, one file per document, beside ADR-040's records** (recommended):
   `profiles/<id>/notes/<sha256 of the path>.json`, written by main, read back by tab id.
3. **Memory only.** Rejected: the issue asks for notes that survive a restart.

## Options: how a note finds its text again after the file changes

1. **The line only.** Rejected: an insertion above it moves every note onto the wrong text.
2. **The quoted text, near the line** (recommended): a note keeps its first line and the text it is about. A
   new read looks for that text at the line, then for the nearest copy elsewhere; none means the text is gone.
3. **A diff from the old text to the new.** Rejected: it needs the old text kept as well, for little gain over 2.

## Decision

Storage option 2, finding option 2.

1. **A note.** An id, its first and last source lines (1-based), the quoted text (a block's text, or the
   selection, at most 2,000 characters), the reader's words (at most 10,000), and when it was made. A document
   has at most 200 notes.
2. **Where.** Main keeps a document's notes in `profiles/<id>/notes/<sha256 of the path>.json`, written whole
   on each change (`0600`, folder `0700`), the newest write winning. The page asks for and sends them by tab
   id (`notes.list`, `notes.save`); main takes the path from its registry (SR-12, SR-18). A tab's notes are
   its file's notes in that profile: two tabs of one file share them.
3. **When they go.** As ADR-040's records: while the file is in a tab or the closed-tab list, then swept;
   *Clear notes* deletes the document's record; deleting a profile deletes the folder.
4. **Following the file.** On each new read, the page places each note again (an own module, unit-tested).
   It keeps the note where its quoted text still sits at its lines, moves it to the nearest copy elsewhere,
   and otherwise marks it **gone**. A gone note stays in the panel with its quote and the words "Text no
   longer in the file". It isn't tinted in the document, and *Copy notes* still copies it, marked the same way.
5. **The panel.** The notes panel sits on the right. It shares that side with the outline and the watch
   panel: opening one closes the other (as ADR-034 already has the outline and the watch panel). It lists the
   document's notes in document order. Each note shows its line, the start of the quote, and the words, with
   Edit and Remove; *Copy notes* and *Clear notes* sit at its top. *Toggle notes* (palette, Ctrl+Shift+N)
   shows and hides it, and the window's session keeps whether it is open. A noted block is tinted, with
   `aria-description="has a note"`. Choosing a note scrolls to its block, and choosing a tinted block's
   marker shows its note.
6. **Adding.** *Add note* (palette, Alt+N, the document's context menu) notes the selection, or the
   block at the caret (source view) or under the last click (rendered view). It opens the panel with the
   note's field focused. Enter on its own saves, Shift+Enter adds a line, and Esc cancels. Both the rendered
   and the source views take notes; the JSON tree, the table and logs don't.
7. **Copying.** *Copy notes* writes the clipboard from the page (`navigator.clipboard.writeText`, as *Copy
   path* does), on the reader's own click or key only. The Markdown is:

   ```markdown
   Notes on `/home/me/work/plan.md`

   1. Line 6:
      > Backfill orders in batches of 10 000.

      Batches of 1 000: 10 000 held locks for seconds last time.
   ```

   Notes come in document order, one numbered item each; a gone note's first line says "(text no longer in
   the file)". The status bar says "Copied 3 notes".

## Consequences

- More document text at rest: the quotes and the reader's own words, in the profile's state folder. SR-18
  widens to cover the `notes/` folder: same modes, hashed names, sweeping and profile deletion, and a cap of
  200 notes and 1 MB per document. T24 covers it.
- Two new IPC channels, `notes.list` and `notes.save`, each by tab id and checked by schema (sizes above).
- The right side gains a third panel, still one at a time. Whether panels should open side by side stays
  ADR-034's open question.
- The clipboard is written only when the reader asks; nothing reads it.

## Revisit triggers

- Readers want notes on other people's documents in a shared folder, or notes written into the file (a
  sidecar file, comments in the Markdown): that's a new decision, as it writes beside the user's files.
- Notes on the JSON tree, the table or logs.
- The owner wants several right-side panels open at once.

## Amendments

- 2026-12-05, while building it: *Add note* is **Alt+N**, not Ctrl+Alt+N. galeo leaves Ctrl+Alt to the
  desktop on Linux (UX §5, checked by the keymap's tests), and on Windows Ctrl+Alt is AltGr, which types
  characters. Alt+N follows Alt+Z (wrap).
- 2026-12-05: noted blocks carry no marker of their own inside the document. With the panel open, clicking a
  tinted block marks its note in the panel and scrolls the panel to it.
