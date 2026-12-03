# ADR-040 — Change marks that survive a restart, and a comparison with the last commit

- Status: Accepted (2026-12-03, owner)
- Date: 2026-12-03
- Deciders: project owner
- Builds on: [ADR-030](ADR-030-change-marks.md) (change marks, baselines in the page),
  [ADR-005](ADR-005-profiles-and-session-persistence.md) (profiles, the state folder, sessions),
  [ADR-026](ADR-026-window-lifecycle-hooks.md) (closing a window). Amends ADR-030's "nothing is
  persisted" (pt 1) by superseding it for the baseline's storage; the rest of ADR-030 stands.

## Context

Change marks (ADR-030) compare a new read with the text the reader last looked at. That baseline lives
in the page's memory, so quitting, a crash of the window, or moving the tab to another window forgets it,
and a change an agent made while galeo was closed is never marked. Issue #89 asks for:

- marks that survive quitting and a restart, including changes made while galeo was closed;
- *Compare with last commit*: marks against `HEAD` for a file in a git repository, and a way back to
  *since you last looked*, with the status bar saying which is shown;
- `git` as an optional system tool, read-only and never touching the network; no git or no repository
  means no git comparison, quietly.

What exists today:
- Each profile has a state folder (`profiles/<id>` in the state directory) holding `session.json` and
  its snapshots, capped at 4 MB and holding paths and positions only (SR-17).
- Main reads every file and decodes it (ADR-013 encodings); the page never names a path to read.
- Main already runs programs without a shell: `runFile` finds a program on the absolute entries of `PATH`
  only, with a timeout and an output cap (`update-mime-database`, the font list).
- The page diffs with `@codemirror/merge` (ADR-030 pt 4); the caps are 2 M characters a document and
  16 M a window.

## Options: where the last-seen text is kept

1. **In `session.json`.** Rejected: it would grow the session from kilobytes to megabytes, every
   session save would rewrite all of it, and the 4 MB cap (SR-17) is there to keep it small.
2. **Only a hash of what was seen.** Not enough: marks need the old text, not only whether it changed.
3. **One compressed file per document in the profile's state folder, written by main** (recommended).
   `profiles/<id>/seen/<sha256 of the path>.json.gz`, holding the path, when it was seen, and the text.
   - Main writes and reads it; the page sends the text it showed and asks for it back by tab id, and main
     takes the path from its own tab registry, never from the page.
   - Survives a restart, a window crash, and a move to another window (it is keyed by path, per profile).
   - Cost: copies of confidential documents at rest in the state folder (see Consequences), and a new
     IPC pair.
4. **Keep the baseline in main's memory, persist at quit.** Rejected: a crash or a killed process loses
   everything since the start, which is the case the feature is for.

## Options: reading `HEAD`

1. **The `git` command on `PATH`, read-only** (recommended). One program, already on the machines of the
   people who need this, and nothing to ship.
2. **A JavaScript git library.** Rejected: a new runtime dependency (the policy's bar) for one read.
3. **Reading `.git` ourselves.** Rejected: loose and packed objects, deltas, worktrees, `.git` files and
   alternates are a lot of format to own for one read.

## Decision

Option 3 for storage, option 1 for git.

1. **What is kept, and where.** Per profile, per file: the text the reader last saw, in
   `profiles/<id>/seen/` as one gzip file per document (Node's `zlib`, a built-in). The folder is created
   `0700` and each file `0600`. A document over ADR-030's 2 M characters is not kept (and gets no marks,
   as today). All records of a profile together are held to 64 MB on disk; past that, the ones seen longest
   ago go first.
2. **When it is written.** Whenever the page sets a baseline (ADR-030 pt 2: first look, leaving the tab,
   *Clear change marks*, a save, the end of edit mode), it also sends the text to main, which writes it
   off the IPC handler, the newest write for a file winning. While a tab is shown, each text it shows is
   sent too, a second after it arrives (the reader saw it), so a window closing, a quit or a crash finds
   it already kept, with no step added to closing a window. A write that fails is logged and forgotten;
   marks are never worth an error.
3. **When it is read.** When a tab first shows its text in a window and the page holds no baseline for it,
   the page asks main for the stored one. If there is one for that file, it is the baseline, so a change
   made while galeo was closed, or in another window, is marked. Otherwise the shown text becomes the
   baseline, as today.
4. **When it goes.** A record lives while its file is in one of the profile's tabs (any window, hibernated
   ones included) or in its closed-tab list. A sweep at start and after each session save drops the rest.
   *Clear change marks* rewrites it with the current text. Deleting a profile deletes its folder.
5. **Git, read-only.** *Compare with last commit* asks main for the tab's `HEAD` version. Main:
   - finds `git` with `findProgram` (absolute `PATH` entries only); none means "no git comparison";
   - runs, without a shell, with the file's folder as the working directory:
     `git -c core.fsmonitor=false -c protocol.allow=never --no-pager show HEAD:./<file name>`;
   - with `GIT_NO_LAZY_FETCH=1`, `GIT_TERMINAL_PROMPT=0`, `GIT_OPTIONAL_LOCKS=0` and
     `GIT_CONFIG_NOSYSTEM=1` set (and `LC_ALL=C`, so its messages can be read), a 5-second timeout and an
     output cap of 8 MB;
   - decodes the blob as the tab's own encoding (ADR-013).
   `git show` of a blob runs no hooks and no textconv. `core.fsmonitor=false` stops a repository's config
   from naming a program to run. `protocol.allow=never` and `GIT_NO_LAZY_FETCH` stop a partial clone from
   fetching a missing object. Not a repository, a file not in `HEAD`, a timeout, or a blob over the cap
   each become a reason the status bar can give ("Not in the last commit"). None is an error.
6. **The two comparisons.** Each tab compares *since you last looked* (the default) or *with the last
   commit*. Palette commands *Compare with last commit* and *Compare with last look* switch it, as does the
   status bar's change count (a menu with both). The status bar says which is shown ("3 changes since last
   commit"). The tab's view state keeps the choice, so the session does too. Against `HEAD` the baseline
   doesn't move when the reader leaves the tab, and saves and edit mode don't reset it. It is read again
   when the file changes, because a commit moves `HEAD`. Edit mode shows no marks in either comparison
   (ADR-030 pt 5).

## Consequences

- **New data at rest:** copies of documents the reader opened, which are confidential (threat model §1),
  sit in the state folder, owner-only, for as long as the file stays in a tab or the closed-tab list.
  The threat model's data classification and B4 gain this, with SR-18: records are written `0600` under
  a `0700` folder, keyed by a hash of the path (the file name says nothing), size-capped, and dropped with
  the tab's history and the profile.
- **New program run:** `git`, as the user, on folders that may hold a hostile repository. SR-19 covers the
  arguments (fixed, the file name only after `HEAD:./`), no shell, absolute `PATH` entries only, the
  config overrides and environment above, no network (`protocol.allow=never`, no lazy fetch), a timeout
  and an output cap. `docs/dependencies.md` lists `git` as an optional system tool.
- **New IPC:** `marks.seen(id, text)` (page → main, capped at 2 M characters, refused for a tab the window
  doesn't own), `marks.lastSeen(id)` and `marks.head(id)` (answers by tab id; main resolves the path).
- ADR-030's limits go away: a restart, a window crash and a move to another window keep the marks.
- Disk: at most 64 MB per profile, compressed (text compresses about four to one).
- A file changed by the reader in another editor while galeo was closed is marked like an agent's
  change: galeo can't tell who wrote it.

## Revisit triggers

- The `seen` folder shows up in a backup or sync tool the owner uses, or the 64 MB cap is too much: keep
  fewer records, or keep only the last N files.
- The owner wants a comparison with the index (staged changes), or with another commit.
- `git` older than 2.44 ignores `GIT_NO_LAZY_FETCH`: if a fetch is ever seen in a partial clone, check
  `git rev-parse --is-shallow-repository` and refuse promisor remotes first.
