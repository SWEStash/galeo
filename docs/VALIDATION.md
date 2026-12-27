# galeo — validation record

What was checked for a release, how, and the result. Automated checks run in CI and in
`npm run preflight`; the manual ones are done on the reference platform (Ubuntu 26.04 LTS, GNOME,
Wayland) before each release. Performance runs use the reference machine: the owner's laptop (Intel
i7-8565U) on that platform.

## Accessibility (WCAG 2.1 AA)

### Automated

- **axe** (`@axe-core/playwright`) on every surface, in the e2e suite: tab bar, document (prose,
  GFM, code, math, diagrams, a wide scrolling diagram) and source and log views in light and dark,
  document states and banners in both schemes, find bar, quick open, palette, About, outline, the
  viewer (a diagram in both schemes, and an image), Settings, status bar, profile menu and dialogs, empty window,
  settings notices, the sandbox-unavailable window, and the crash-loop message (axe-core run in the
  page through main, as Playwright loses a crashed page).
  Edit mode and split (v0.2): the editor with unsaved changes and its tab, split view (reading
  and editing), a refused save in the status bar, the changed- and deleted-on-disk bars, the
  unsaved-changes question, Show diff, the find bar with its replace row, an MDX article and an
  MDX syntax error, each in both schemes (`accessibility`, `split`, `edit`, `replace` and `mdx`
  specs).
  The drop overlay is decorative (`aria-hidden`); quick open is the keyboard way to open files.
  Reading comfort (v0.3): the status bar showing a tab's reader width, and an open font picker's list,
  in both schemes (`reader-width` and `settings-tab` specs); About opened from the profile menu
  (`profiles` spec). An open picker hides the rest of the page from assistive tech, so axe checks the
  list there and the closed Settings view on its own.
  Moving tabs (v0.3): the *Move tab to window…* list, its first window focused, in both schemes
  (`tab-move` spec).
- **Contrast** (`tests/unit/design/colour-contrast.test.ts`): text tokens at 4.5:1 and focus ring
  and text-field borders at 3:1 on the page and on panels, in both schemes; the 8 accent presets
  at 3:1 on the tab bar; every code-highlighting colour at 4.5:1 on code blocks. Colour in the JSON
  tree and in logs (v0.4): the tree's classes use only checked tokens, and every colour on a log
  line (text, timestamp, keys, its level word) reads at 4.5:1 on the tinted error and warning lines.
  axe on the JSON tree in both schemes (`accessibility` spec).

### Manual (keyboard only, then Orca)

Record the date, the build and the result of each row.

| Check | How | Result |
|---|---|---|
| Open, read and close documents without a mouse | `galeo` a file; Ctrl+P, type, Enter; Ctrl+Tab between tabs; Ctrl+W | Pass (2026-10-06, `.deb`; 0.2.0 `.deb`, 2026-10-15; 0.4.0 `.deb`, 2026-10-28; 0.5.0 `.deb`, 2026-11-03; 0.5.1 `.deb`, 2026-11-04; 0.8.0 `.deb`, 2026-11-11; 0.9.0 `.deb`, 2026-11-13; 0.10.0 `.deb`, 2026-11-19; 0.11.0 `.deb`, 2026-11-26; 0.11.1 `.deb`, 2026-11-27; 0.12.0 `.deb`, 2026-12-11; 0.13.0 `.deb`, 2026-12-27, reported by the owner) |
| Every overlay traps focus and gives it back | Ctrl+P, Ctrl+Shift+P, Ctrl+F, Ctrl+Shift+O, About, Settings (Ctrl+,), profile menu (Ctrl+Shift+M): Tab stays inside, Esc returns to the document | Pass (2026-10-06, `.deb`) |
| Focus is always visible | Tab through the tab bar, status bar, Settings and dialogs in light and dark | Pass (2026-10-06, `.deb`) |
| Source and log views scroll by keyboard | Ctrl+U, then Tab into the text; arrows, PgUp/PgDn, Home/End; End follows a log | Pass (2026-10-06, `.deb`) |
| Orca: tabs | Turn Orca on (Super+Alt+S). Open three files, press Ctrl+Tab: Orca says each tab's name and "tab, n of 3"; on a file being rewritten it adds "reloaded from disk", on a deleted one "file missing" | Pass (2026-10-06, `.deb`) |
| Orca: reading a document | Click into a document and use Orca's browse keys: H jumps heading to heading and reads them, L list by list, T to a table (it reads the header cells with each cell), K link by link; a task item reads as "checkbox, checked" plus its text | Pass (2026-10-06, `.deb`) |
| Orca: overlays | Ctrl+P: Orca says "Quick open", then the result count ("3 results"); arrows read each result. Ctrl+Shift+P reads each command with its keys. Ctrl+F, type: it says "n of m". Esc: focus is back on the document | Pass (2026-10-06, `.deb`) |
| Orca: status messages | Save a shown file from an editor: it says "Reloaded". In the palette, choose "Toggle edit mode": it says "Press Ctrl+E" | Pass (2026-10-06, `.deb`) |
| Zoom 200 % | Ctrl++ to 200 % on a long document: no clipped text in the chrome | Pass (2026-10-06, `.deb`) |
| Edit and save without a mouse (v0.2) | Ctrl+E, type, Ctrl+S; Ctrl+E again reads. Ctrl+W, Ctrl+Shift+W, Ctrl+Q and deleting the profile with unsaved changes each ask; Tab moves between Cancel, Don't save and Save; Esc cancels and the caret is back in the editor | Pass (2026-10-15, `.deb` 0.2.0; 0.4.0 `.deb`, 2026-10-28; 0.5.0 `.deb`, 2026-11-03; 0.5.1 `.deb`, 2026-11-04) |
| File changed on disk, by keyboard (v0.2) | With unsaved changes, change the file in another editor: Shift+Tab from the editor reaches Load theirs, Keep mine and Show diff; each choice puts the caret back in the editor. Show diff: Esc returns to its button. With unsaved changes again, delete the file: "File deleted on disk", and Save again writes it back (with nothing unsaved, the tab shows "File not found" and comes back with the file) | Pass (2026-10-15, `.deb` 0.2.0) |
| Split and editor basics by keyboard (v0.2) | Ctrl+\; Tab to the divider, ←/→ move it, Home resets it. Ctrl+H, type, Enter replaces one, Replace all, Ctrl+Z undoes it all. Ctrl+D twice, Shift+Alt+↓, then type at every cursor; Esc leaves one | Pass (2026-10-15, `.deb` 0.2.0) |
| Orca: editing (v0.2) | Ctrl+E then Ctrl+Tab away and back: the tab reads "…, edit mode", and once typed in "…, unsaved changes". Ctrl+S: "Saved". A refused save reads its reason. The changed-on-disk bar reads "File changed on disk"; the unsaved question reads "Save changes to <name>?" and each button | Pass (2026-10-15, `.deb` 0.2.0) |
| Orca: diff, split and replace (v0.2) | Show diff reads "Changes: mine \| theirs", then "Mine (unsaved)" and "Theirs (on disk)" as read-only text. The divider reads "Resize source and preview" with its value as it moves. Replace all reads "Replaced N" once (not twice with the editor's own message). Several cursors: typing reads as usual | Pass (2026-10-15, `.deb` 0.2.0) |
| Orca: search tabs and filling quick open (v0.4) | Close two tabs, Ctrl+Shift+A: Orca says "Search tabs", the count ("4 tabs") and each row's name and folder under "Open tabs" and "Recently closed"; Enter on a closed one brings it back where it was. Ctrl+P, arrow to a result: Orca reads its name and folder, then "Tab fills in its path"; Tab: "Filled ~/…". Home/End move the caret in both fields | Pass (2026-10-28, `.deb` 0.4.0; quick open again, 0.5.0 `.deb`, 2026-11-03; 0.5.1 `.deb`, 2026-11-04) |
| Orca: tabs on the left (v0.4) | With *Tabs: Left*: Orca reads the list as vertical tabs ("Open documents") and each row's name, folder and marks; ↑/↓ move between rows. Ctrl+Shift+B: Orca hears "Tab panel collapsed", and the markers still read the full name and folder. The panel button says "Collapse tab panel" / "Expand tab panel" and whether it is expanded; the divider says "Resize tab panel, 220 pixels" and its arrows change the number | Pass (2026-10-28, `.deb` 0.4.0) |
| Orca: tab overview (v0.4) | Ctrl+Shift+E: Orca says "Tab overview" and the shown tab's card: its name, folder, marks ("unsaved changes"), format, "shown now" and its position ("2 of 5"); the arrows read each card; Delete on an edited card asks first and Cancel goes back to the card; Esc returns to the document | Pass (2026-10-28, `.deb` 0.4.0) |
| JSON tree and log colours, then Orca (v0.4) | Open a JSON file and a service log, in light and then dark: the tree's keys, numbers, booleans and null in one colour, strings in another, previews muted; the log's timestamps muted, level words in their level's colour, `key=value` keys in colour, error and warning lines faintly tinted. Orca reads each tree row and log line as before ("name: \"galeo\"", the whole line) | Pass (2026-10-28, `.deb` 0.4.0) |
| Orca: find in all tabs (v0.4) | Ctrl+Shift+F, type a word in three tabs: Orca says "Find in all tabs", then "Searching…" and the total ("6 matches in 3 tabs"); ↓ reads each match with its line and the tab group's name and count; Match case reads as a toggle; Enter shows the tab and Orca reads the find bar with the word and "2 of 3"; Esc returns to the document | Pass (2026-10-28, `.deb` 0.4.0; 0.5.0 `.deb`, 2026-11-03; 0.5.1 `.deb`, 2026-11-04) |
| Data views by keyboard, then Orca (v0.3) | In a CSV table the arrows move cell to cell and Orca reads each cell; in a JSON tree the arrows expand and collapse items and Orca reads each one | Pass (2026-10-20, `.deb` 0.3.0) |
| Orca: change marks (v0.6) | Show another tab, change the first tab's file from a terminal: Ctrl+Tab reads it with "…, changed on disk". Show it: F7 says "Change 1 of N" and Orca reads the block with "changed" ("text removed before this" after a removal); Shift+F7 goes back; *Clear change marks* in the palette removes them | Pass (2026-11-05, `.deb` 0.6.0) |
| Orca: callouts, front matter and task counts (v0.6) | A `> [!WARNING]` reads its title, then its text; flat front matter reads as a list of terms and values; Ctrl+Shift+O reads a heading as "Plan (2 of 5 tasks done)"; the status bar says "7 of 12 tasks" | Pass (2026-11-05, `.deb` 0.6.0) |
| Task boxes and Tab by keyboard, then Orca (v0.6) | Reading: Tab to a task box, Space ticks it in the file (`cat` shows `[x]`), Orca reads "checkbox, checked". Edit mode: Tab indents a list line, Shift+Tab un-indents; Esc then Tab, and Ctrl+M then Tab, move the focus out of the editor; Orca reads the editor's description | Pass (2026-11-05, `.deb` 0.6.0) |
| Orca: broken links (v0.6) | A link to a file that doesn't exist has a wavy underline; Orca reads it with "file not found" | Pass (2026-11-05, `.deb` 0.6.0) |
| The new look by keyboard, then Orca (v0.7) | In light and dark, both tab layouts: Tab reaches `+`, `▦`, `⌕`, `⋯` and the status bar's view menu, Follow, zoom and width, each with a visible 1 px ring; Orca reads each button's name with its shortcut ("Search tabs (Ctrl+Shift+A)") | Pass (2026-11-07, `.deb` 0.7.0) |
| Menus by keyboard, then Orca (v0.7) | Shift+F10 on a tab opens its menu (Pin, Move…, Copy path…), on a document the document's (Back, Find…, Edit, Export to PDF…); Orca reads each entry; a pinned tab reads "…, pinned" | Pass (2026-11-07, `.deb` 0.7.0) |
| Copy buttons, then Orca (v0.7) | Tab to a code block's Copy button: it shows, Orca reads "Copy code"; Enter copies and Orca says "Copied" | Pass (2026-11-07, `.deb` 0.7.0) |

## Performance

Measured with a [performance run](development.md#performance-runs): medians of 10 runs; a cold start
is a typical launch: galeo not running, its caches from earlier launches kept.

Reference machine: Intel i7-8565U laptop, 45 GB, Ubuntu 26.04, on AC, performance profile.
0.1.0 was recorded on 2026-10-07 (Electron 44.7.0, Mermaid 12.1.0); the 0.2.0 candidate on
2026-10-11 (Electron 44.7.0, Mermaid 12.1.0, headless); 0.2.0 on 2026-10-14 (Electron 44.7.2,
Mermaid 12.1.0, headless), with a new 50 KB reference document of the same size and structure;
0.3.0 on 2026-10-20 (Electron 44.9.2, Mermaid 12.2.0, headless, load average 0.1 before the run).
0.4.0 on 2026-10-28 (Electron 45.1.0, Mermaid 12.2.0, headless, load average 0.6 before the run).
0.5.0 on 2026-11-03 (Electron 45.2.1, Mermaid 12.2.0, headless, load average 0.15 before the run).
0.5.1 on 2026-11-04 (Electron 45.2.1, Mermaid 12.2.0, headless, load average 0.5 before the run; the app
is 0.5.0's, with the apt repository's key added to the package).
0.8.0 on 2026-11-11 (Electron 45.3.0, Mermaid 12.2.0, headless, load average 0.5 before the run, on the
version commit `74dee2a`; the fixes after it changed styles and labels only, and preflight's performance
pass held on the tagged commit `b779197`).
0.8.1 (2026-11-12): no run, by the owner's call: the patch changes only how a new tab finds its link's heading.
0.9.0 on 2026-11-13 (Electron 45.3.2, Mermaid 12.2.0, headless, load average 0.4 before the run, on the version
commit `592363d`). A first run, while the machine was busy (load average up to 5.6), measured 18.1 ms for the warm
tab switch, over its budget. In the recorded run, another project's job kept the processor busy and hot (78 °C), and
the 1 MB plan's reread took past the renderer's 2 s limit once, so the change-marks test saw the source view and
failed; its row is from a re-run of that test alone, at a load average of 1.1. Showing the plan's new text took
4.2 s there (3.2 s in 0.8.0), reading and rendering it again on that busy machine.
0.10.0 on 2026-11-19 (Electron 45.4.1, Mermaid 12.2.0, headless, load average 0.3 before the run, on `baa37a8`,
before the version commit). Typing in split is also timed with Vim keys and spell check on, held to the same budget.
Showing the 1 MB plan's new text took 3.3 s.
0.11.0 on 2026-11-25 (Electron 45.4.1, Mermaid 12.2.0, headless, load average 0.66 before the run, on the
version commit `1ef99b5`). Showing the 1 MB plan's new text took 2.5 s.
0.11.1 on 2026-11-27 (Electron 45.5.0, Mermaid 12.2.0, headless, load average 0.25 before the run, on the
version commit `e4307d6`; a first run, started under load, failed four budgets and is not the record). Showing
the 1 MB plan's new text took 3.4 s.
0.12.0 on 2026-12-11 (Electron 45.7.0, Mermaid 12.4.1, headless, load average 0.87 before the run, on `ebdf003`,
the fix after the version commit; the commit after it, `9614816`, changed one end-to-end test only). Earlier runs
on the version commit `9e415e4`, under a load average of 1.2 to 10 from other work on the machine, measured
1532–1595 ms for the diff, over its budget; timing the diff's own commit against the version commit in turn gave
the same gap, so the machine was slower, not the code. Showing the 1 MB plan's new text took 3.1 s.
0.13.0 on 2026-12-26 (Electron 45.8.2, Mermaid 12.4.1, headless, load average 0.77 before the run, on the
version commit, `77dd903`). Showing the 1 MB plan's new text took 2.7 s.
0.7.0 on 2026-11-06 (Electron 45.2.3, Mermaid 12.2.0, headless, load average 0.4 before the run, on the
version commit `b81dc15`; the fixes after it changed styles, tooltips and print only, and preflight's
performance pass held on the tagged commit).
0.6.0 on 2026-11-05 (Electron 45.2.3, Mermaid 12.2.0, headless). A first run, under a load average that
rose from 0.8 to 2.7, measured 812 ms and 1356 ms for the two cold starts, over their budgets; the two
cold-start rows and the change-marks row are from a re-run at a load average of 1.1 to 1.35, the others
from the first run, all within their budgets. Showing the 1 MB plan's new text took 3.4 s (reading and
rendering it again, without the marks).
A first 0.4.0 run, under a load average of 1.6, measured 1253 ms (p95 1402) for the 50 KB document,
over its budget, and 593 ms for the window; the run above, an hour later on a quiet machine, is the
record. The JSON tree (1825 and 2102 ms) and CSV table (3063 and 3232 ms) opened slower than in 0.3.0
in both runs, within their budgets; these are medians of 3.
The memory baseline (1377 MB) was set by the owner on 2026-10-06, on Electron 44.5.1, after the
Electron and Mermaid updates (1257 → 1377 MB).

| Metric | Budget | 0.1.0 | 0.2.0 candidate | 0.2.0 | 0.3.0 | 0.4.0 | 0.5.0 | 0.5.1 | 0.6.0 | 0.7.0 | 0.8.0 | 0.9.0 | 0.10.0 | 0.11.0 | 0.11.1 | 0.12.0 | 0.13.0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cold start → window painted | 650 ms (2026-10-21; 850 ms until then; PRD target 500 ms) | 473 ms (p95 738) | 750 ms (p95 901) | 813 ms (p95 916) | 811 ms (p95 841) | 569 ms (p95 657) | 525 ms (p95 905) | 414 ms (p95 672) | 451 ms (p95 495) | 464 ms (p95 711) | 434 ms (p95 709) | 388 ms (p95 465) | 443 ms (p95 705) | 426 ms (p95 735) | 466 ms (p95 716) | 448 ms (p95 710) | 483 ms (p95 747) |
| Cold start → 50 KB document painted | 1250 ms (2026-10-21; 1300 ms until then; PRD target 500 ms) | 1198 ms (p95 1514) | 1255 ms (p95 1344) | 1263 ms (p95 1356) | 1264 ms (p95 1306) | 1148 ms (p95 1279) | 935 ms (p95 997) | 886 ms (p95 1390) | 916 ms (p95 1118) | 937 ms (p95 998) | 989 ms (p95 1136) | 866 ms (p95 998) | 901 ms (p95 1182) | 835 ms (p95 863) | 975 ms (p95 1889) | 877 ms (p95 1164) | 962 ms (p95 1197) |
| Switch to a warm tab | 17 ms (one frame) | 16.1 ms (p95 17.3) | 15.2 ms (p95 25.3) | 15.5 ms (p95 17.4) | 16.3 ms (p95 17.7) | 14.9 ms (p95 15.9) | 15.9 ms (p95 16.7) | 16.4 ms (p95 18.0) | 15.6 ms (p95 16.5) | 13.1 ms (p95 15.6) | 15.3 ms (p95 18.1) | 16.3 ms (p95 23.5) | 15.4 ms (p95 18.8) | 14.3 ms (p95 18.1) | 15.3 ms (p95 17.7) | 13.9 ms (p95 18.9) | 14.9 ms (p95 21.5) |
| Wake a hibernated tab | 150 ms | 54 ms (p95 92) | 37 ms (p95 106) | 75 ms (p95 89) | 54 ms (p95 84) | 86 ms (p95 97) | 34 ms (p95 79) | 34 ms (p95 68) | 103 ms (p95 126) | 96 ms (p95 134) | 94 ms (p95 116) | 108 ms (p95 154) | 104 ms (p95 132) | 90 ms (p95 106) | 101 ms (p95 141) | 92 ms (p95 115) | 100 ms (p95 126) |
| Reading past 40 diagrams (a screen, then a pause) | reported | p95 16.7 ms; 0 of 432 frames over 34 ms | p95 16.8 ms; 0 of 432 frames over 34 ms | p95 16.8 ms; 0 of 432 frames over 34 ms | p95 16.8 ms; 0 of 432 frames over 34 ms | p95 16.8 ms; 1 of 432 frames over 34 ms | p95 16.8 ms; 0 of 432 frames over 34 ms | p95 16.8 ms; 0 of 432 frames over 34 ms | p95 16.8 ms; 8 of 432 frames over 34 ms | p95 16.8 ms; 0 of 432 frames over 34 ms | p95 16.8 ms; 0 of 432 frames over 34 ms | p95 16.8 ms; 0 of 432 frames over 34 ms | p95 16.7 ms; 0 of 432 frames over 34 ms | p95 16.7 ms; 0 of 432 frames over 34 ms | p95 16.8 ms; 1 of 432 frames over 34 ms | p95 16.7 ms; 0 of 432 frames over 34 ms | p95 16.8 ms; 2 of 432 frames over 34 ms |
| Memory, 3 profiles / 20 tabs / ≤ 3 warm per window | baseline, + 10 % fails | 1384 MB (baseline 1377 MB, `tests/perf/memory-baseline.json`) | 1386 MB | 1426 MB | 1435 MB (+4.2 %) | 1395 MB (+1.3 %) | 1429 MB (+3.8 %) | 1413 MB (+2.6 %) | 1488 MB (+8.1 %) | 1424 MB (+3.4 %) | 1424 MB (+3.4 %) | 1346 MB (−2.3 %) | 1438 MB (+4.4 %) | 1392 MB (+1.1 %) | 1375 MB (−0.1 %) | 1421 MB (+3.2 %) | 1388 MB (+0.8 %) |
| Typing in split, 5,000-word article: last keystroke → preview painted (v0.2) | 300 ms (owner, 2026-10-09) | — | 255 ms (p95 286) | 275 ms (p95 319) | 265 ms (p95 300) | 281 ms (p95 358) | 268 ms (p95 299) | 257 ms (p95 281) | 246 ms (p95 276) | 257 ms (p95 349) | 247 ms (p95 267) | 272 ms (p95 334) | 268 ms (p95 297) | 238 ms (p95 266) | 255 ms (p95 281) | 253 ms (p95 267) | 251 ms (p95 279) |
| Typing in split as above, with Vim keys and spell check on (v0.10) | 300 ms (as above) | — | — | — | — | — | — | — | — | — | — | — | 264 ms (p95 309) | 244 ms (p95 270) | 256 ms (p95 282) | 245 ms (p95 282) | 272 ms (p95 288) |
| Open a 10 MB / 200,000-node JSON as a tree: launch → first row painted (v0.3) | 3000 ms (starting value) | — | — | — | 1462 ms | 2102 ms | 1446 ms | 1367 ms | 1804 ms | 1473 ms | 1489 ms | 1321 ms | 1537 ms | 1216 ms | 1387 ms | 1320 ms | 1308 ms |
| Open a 99 MB CSV as a table: launch → first row painted (v0.3) | 5000 ms (ADR-020) | — | — | — | 2722 ms | 3232 ms | 2588 ms | 2578 ms | 3237 ms | 2654 ms | 2462 ms | 2472 ms | 2715 ms | 2322 ms | 2643 ms | 3005 ms | 3006 ms |
| Scrolling that tree or that table (v0.3) | median ≤ 34 ms per frame | — | — | — | 16.7 ms (p95 16.7) both | 16.7 ms (p95 16.7) both | 16.7 ms (p95 16.8) both | 16.7 ms (p95 16.8) both | 16.7 ms (p95 16.8) both | 16.7 ms (p95 16.7) both | 16.7 ms (p95 16.8) both | 16.7 ms (p95 16.8) both | 16.7 ms (p95 16.7) both | 16.7 ms (p95 16.8) both | 16.7 ms (p95 16.8) both | 16.7 ms (p95 16.7) both | 16.7 ms (p95 16.7) both |
| Memory, a 99 MB CSV table and a 10 MB JSON tree open in one window (v0.3) | baseline, + 10 % fails | — | — | — | 1026 MB | 1004 MB | 1220 MB | 1011 MB | 1025 MB | 979 MB | 945 MB | 903 MB | 958 MB | 930 MB | 920 MB | 1068 MB | 1046 MB |
| Paging through a 100 MB log (v0.4) | 17 ms per frame (2026-10-26) | — | — | — | — | 16.7 ms (p95 33.4) | 16.7 ms (p95 33.3) | 16.7 ms (p95 33.3) | 16.7 ms (p95 33.4) | 16.7 ms (p95 16.8) | 16.7 ms (p95 16.8) | 16.7 ms (p95 16.7) | 16.7 ms (p95 16.7) | 16.7 ms (p95 16.7) | 16.7 ms (p95 16.8) | 16.7 ms (p95 16.8) | 16.7 ms (p95 16.8) |
| A line appended to a followed 100 MB log, painted (v0.4) | 500 ms (2026-11-07; 2000 ms from 2026-10-26) | — | — | — | — | 1567 ms (p95 1947) | 1358 ms (p95 1401) | 1324 ms (p95 1489) | 1664 ms (p95 1765) | 1363 ms (p95 1389) | 263 ms (p95 284) | 225 ms (p95 294) | 224 ms (p95 279) | 226 ms (p95 270) | 228 ms (p95 280) | 226 ms (p95 271) | 238 ms (p95 283) |
| Find in all tabs over three 100 MB tabs: the longest main is busy at once (v0.5) | 100 ms (2026-11-02) | — | — | — | — | — | 19 ms; the other window 8 ms; a query 1830 ms | 17 ms; the other window 12 ms; a query 1375 ms | 23 ms; the other window 15 ms; a query 1856 ms | 18 ms; the other window 11 ms; a query 1362 ms | 22 ms; the other window 11 ms; a query 1874 ms | 12 ms; the other window 7 ms; a query 1335 ms | 14 ms; the other window 9 ms; a query 1350 ms | 19 ms; the other window 11 ms; a query 1329 ms | 22 ms; the other window 11 ms; a query 1835 ms | 11 ms; the other window 8 ms; a query 1338 ms | 12 ms; the other window 8 ms; a query 1336 ms |
| Coming back to a 1 MB plan with 50 scattered changes: new text shown → all marks drawn (v0.6) | 100 ms (2026-11-05) | — | — | — | — | — | — | — | 19 ms (min 15, max 31) | 20 ms (min 12, max 26) | 19 ms (min 11, max 23) | 22 ms (min 20, max 27) | 13 ms (min 12, max 18) | 16 ms (min 9, max 17) | 19 ms (min 12, max 28) | 14 ms (min 11, max 29) | 18 ms (min 14, max 19) |
| Open an 18 MB patch of 450,000 lines in 25 files as a diff: launch → first row painted; scrolling it (v0.12) | 1500 ms (2026-12-03) | — | — | — | — | — | — | — | — | — | — | — | — | — | — | 1422 ms; 16.7 ms per frame (p95 16.7) | 1437 ms; 16.7 ms per frame (p95 16.8) |

The v0.3 rows were first measured on 2026-10-16 during development (headless, Electron 44.8.0, the
machine under a load average of 2–3, so not release figures): the JSON tree opened in 1550–1986 ms and
the CSV table in 2957–3308 ms, both scrolling at 16.7 ms per frame (p95 16.8); the large-data memory
was 1013–1215 MB: runs land near one end or the other (when garbage is collected), so the higher is
its baseline (`largeDataMemoryMB` in `tests/perf/memory-baseline.json`).
Building the commit before the tree and table and the one after, and timing their cold starts in turn
under the same load, gave the same figures: the views' code adds nothing measurable to a cold start.

Cold start during v0.4 (2026-10-21): the window waited ~310 ms for
the page's own files, because Chromium's D-Bus theme settings arrived while the window existed and
re-theming it held main's thread; then ~100 ms for `app.info`. The first window now opens after the
theme settings, and the page paints from the start info its window was created with. Strict
headless medians: window 853 → 571 and 577 ms, 50 KB document 1249 → 1119 and 1106 ms (two runs
each). On the owner's Wayland desktop (direct launches, two interleaved pairs of 10 against the
build before): window 941 and 940 → 668 and 656 ms. The budgets became 650 ms and 1250 ms.

The log rows were first measured on 2026-10-26 during development (headless, not release figures),
before log lines had colour: 16.7 ms per frame paging (p95 16.8–33.3), 1609–1762 ms for an appended
line, nearly all of it reading the whole file again. With colour, under a load average of 2.5–4.5
(another project's tests running): 16.7 ms and 1502–1714 ms in three runs, 33.3 ms and 2278 ms in
one. Colouring a line costs about 4 µs, about 0.3 ms for a screen of 80 lines.

The find-in-all-tabs row was first measured on 2026-11-02 during development (headless, not release
figures), with three never-shown 100 MB tabs (ASCII, multibyte UTF-8 and Windows-1252) and a second
window calling main throughout. While main decoded each file and copied its text to the task worker,
main stayed busy for up to 463–600 ms at once (medians of three runs), and the other window waited as
long. With the bytes handed to the worker undecoded and uncopied: 12–22 ms, and 10–12 ms for the
other window; a query took 1.3–1.9 s instead of 2.0–2.1 s.

The first strict run of the 0.2.0 candidate measured 913 ms for a blank window: its first
launches after a fresh build, with the operating system's file cache cold. A run straight after
gave the 750 ms above; cold starts in the regular test runs since v0.2 began measure 740–760 ms.

## Keyboard map (UX §5)

- **Conformance**: `tests/e2e/palette.spec.ts` checks that the palette lists every v0.1 row of the
  UX §5 map with its keys, on Linux and macOS (go to tab 1–8 as eight entries; the find bar's
  Enter/Shift+Enter in `find.spec`), and the v0.2 rows: edit mode, save, split view and find &
  replace. The editing keys (Ctrl+D, Ctrl+Shift+L, Shift+Alt+↑/↓, Ctrl+click, Alt+drag) are
  CodeMirror's and outside the palette; `replace.spec` presses each in the real window.
- **GNOME conflicts**: `src/shared/keymap.test.ts`, and `source-view.test.ts` for the keys edit
  mode adds, keep the Linux map free of Super, of Ctrl+Alt, and of GNOME's own Alt keys (Alt+Tab,
  Alt+Esc, Alt+Space, Alt+F1–F10, Alt+Print). Checked against `gsettings` on Ubuntu 26.04 (GNOME's
  `wm`, `shell`, `mutter` and `media-keys` bindings) on 2026-10-05: galeo's Alt keys are Alt+Z
  and Alt+←/→, which GNOME doesn't bind. Edit mode, checked against the `wm` and `media-keys`
  bindings on 2026-10-10: GNOME switches workspaces with Ctrl+Alt+↑/↓, so adding a cursor
  above/below is Shift+Alt+↑/↓; its window-drag modifier is Super, leaving Alt+drag to the editor.
  Reader width (v0.3), checked on 2026-10-18: Alt++ / Alt+=, Alt+- and Alt+0 are bound nowhere in
  those schemas (the magnifier's zoom keys are Super+Alt+= and Super+Alt+-), nor in CodeMirror's edit
  keys; the palette spec lists them with the keyboard map.
  Search tabs (v0.4), checked on 2026-10-21: Ctrl+Shift+A is bound nowhere in GNOME's schemas nor
  by IBus (its emoji keys are Super+. and Super+;); only the Ptyxis terminal uses it, inside its
  own window.
  Find in all tabs (v0.4), checked on 2026-10-26: Ctrl+Shift+F is bound nowhere in those GNOME
  schemas nor by IBus (emoji Super+. and Super+;, Unicode Ctrl+Shift+U).
  Tab overview (v0.4), checked on 2026-10-21: Ctrl+Shift+E is bound nowhere in those GNOME schemas
  nor by IBus (emoji Super+. and Super+;, Unicode Ctrl+Shift+U); the Ghostty terminal uses it for a
  split, inside its own window, which shows no desktop-wide binding takes it first.
  Tabs on the left (v0.4), checked on 2026-10-22: Ctrl+Shift+B is bound nowhere in those GNOME
  schemas (wm, media keys, shell, mutter) nor by IBus (emoji Super+. and Super+;, Unicode
  Ctrl+Shift+U, input switch Super+Space).

## Desktop and Wayland (manual)

On the reference platform with the installed `.deb`; Playwright runs under X11 and can't show
these.

| Check | Result |
|---|---|
| Double-click a `.md` in Files; *Open With → galeo*; set galeo as the default for `.md`, `.txt`, `.log`; a `.markdown` opens too | Pass (2026-10-06; again after removing and reinstalling the `.deb`, 2026-10-07; a double-click and *Open With* again, 0.5.0 `.deb`, 2026-11-03; 0.5.1 `.deb`, 2026-11-04) |
| `galeo file.md` and `gal file.md` from a terminal (the `.deb`'s `/usr/bin/galeo` and `/usr/bin/gal`); the AppImage's "Install command-line launcher" then `galeo` | Pass (2026-10-06; `.deb` again on 2026-10-07; as `galeo`/`gal`, `.deb` 0.2.0, 2026-10-15; 0.5.0 `.deb`, 2026-11-03; 0.5.1 `.deb`, 2026-11-04) |
| Uninstall the AppImage's launcher (v0.4): after *Install command-line launcher*, *Uninstall command-line launcher* names what it removed; `galeo` is no longer found in a new terminal, galeo is gone from the applications grid, and an `.mdx` file is no longer *MDX document* in Files. A hand-written `~/.local/bin/galeo` stays, and the message names it | Pass (2026-10-28, AppImage 0.4.0; install and uninstall, AppImage 0.5.0, 2026-11-03) |
| Terminal arguments (v0.5): `galeo --profile acme a.md` opens in an *acme* window; `galeo b.md --new-window` opens a new window (the command reads flags anywhere); `galeo --bogus` refuses with "unknown option: --bogus" | Pass (2026-11-03, `.deb` 0.5.0; `.deb` 0.5.1, 2026-11-04) |
| Default app (v0.5): a document's links to `script.js`, `photo.png` and `archive.zip` each open in a tab; on the script's tab the document menu's *Open with default app* is greyed out; on the image and the archive it is offered and opens the system's viewer and archive manager | Pass (2026-11-03, `.deb` 0.5.0; `.deb` 0.5.1, 2026-11-04) |
| Quick open (v0.5): with three tabs open from a folder outside a git repository, a query only the folder spells (`samples`) lists none of them; one that reaches the name (`samples/al`) lists it | Pass (2026-11-03, `.deb` 0.5.0; `.deb` 0.5.1, 2026-11-04) |
| Find in all tabs over three 100 MB logs (v0.5): while it searches, the tab bar, scrolling the shown log and Esc respond at once; it ends with a total | Pass (2026-11-03, `.deb` 0.5.0; `.deb` 0.5.1, 2026-11-04) | None |
| The apt repository's key (v0.5.1): after `sudo apt install ./galeo_0.5.1_amd64.deb`, `/usr/share/keyrings/galeo-archive-keyring.asc` is the same file as `packaging/linux/galeo-archive-keyring.asc`; `sudo apt remove galeo` deletes it; installing again puts it back | Pass (2026-11-04, `.deb` 0.5.1) |
| Install from the apt repository (v0.5.1): the setup block in the README, run as written, ends with galeo installed; `apt policy galeo` shows it installed from `https://swestash.github.io/galeo/apt`, and the keyring is the committed key | Pass (2026-11-05, 0.5.1; deploy run 41959569152) |
| The apt repository's key on remove (v0.8): `sudo apt remove galeo` keeps `/usr/share/keyrings/galeo-archive-keyring.asc`, and `sudo apt install galeo` then works; `sudo apt purge galeo` deletes it | Pass (2026-11-11, `.deb` 0.8.0, [#36](https://github.com/SWEStash/galeo/issues/36)) |
| Upgrade from the apt repository: with an older galeo installed from the repository, `sudo apt update && sudo apt upgrade` installs the new release, settings and session kept | Pass (2026-11-12, 0.7.0 → 0.8.0, [#37](https://github.com/SWEStash/galeo/issues/37); 2026-11-14, 0.8.1 → 0.9.0; 2026-11-21, 0.9.0 → 0.10.0; 2026-11-26, 0.10.0 → 0.11.0; 2026-11-27, 0.11.0 → 0.11.1; 2026-12-11, 0.12.0: `apt policy galeo` showed 0.12.0 from the repository, galeo already at 0.12.0 from the release check's `.deb`, so no upgrade ran) |
| The `.rpm` on Fedora (v0.9, preview, CI): `scripts/rpm-install-check.sh` in a `fedora` container on x64 and arm64 installs it, reinstalls it as an upgrade does (galeo, `gal`, the key and the MDX type kept), starts it sandboxed and removes it (the key kept) | Pass (2026-11-13, the 0.9.0 candidate: release dry run 43479414419, 18 of 18 checks on x64 and on arm64; [#54](https://github.com/SWEStash/galeo/issues/54)) |
| Install from the dnf repository (v0.9, preview, CI): the Pages workflow installs galeo with dnf from the signed repository (`gpgcheck`, `repo_gpgcheck`) on x64 and arm64 before it deploys | Pass (2026-11-14, 0.9.0: Pages deploy 43552673528 installed `galeo-0.9.0-1.x86_64` and `galeo-0.9.0-1.aarch64`; the first deploy, 43540824415, failed in the check itself, which hid Fedora's own repositories, fixed in `c66ee8a`; [#54](https://github.com/SWEStash/galeo/issues/54); 2026-11-21, 0.10.0: Pages deploy 44973444097 installed `galeo-0.10.0-1.x86_64` and `galeo-0.10.0-1.aarch64`; 2026-11-26, 0.11.0: Pages deploy 45904660472 installed `galeo-0.11.0-1.x86_64` and `galeo-0.11.0-1.aarch64`; 2026-11-27, 0.11.1: Pages deploy 46043481593 installed `galeo-0.11.1-1.x86_64` and `galeo-0.11.1-1.aarch64`; 2026-12-11, 0.12.0: Pages deploy 48733366564 installed `galeo-0.12.0-1.x86_64` and `galeo-0.12.0-1.aarch64`) |
| Two profiles' windows open: `galeo --profile acme a.md`, a double-click in Files, a drop from Files and a plain `galeo` each land in the right window (a plain one in the window focused last) | Pass (2026-10-07; 0.2.0 `.deb`, 2026-10-15) |
| Drop files from Files onto the document area: they open after the shown tab, the first one shown | Pass (2026-10-05) |
| Drop onto a tab (the caret between tabs): they open at the caret | Pass (2026-10-05) |
| Drop onto the empty tab-bar space (the window-drag region) | Pass (2026-10-05) |
| Drop a folder: quick open opens on it | Pass (2026-10-05) |
| `galeo file.md` while galeo is on another workspace: GNOME's "galeo is ready" notice, no workspace switch | Pass (2026-10-05, Ubuntu 26.04; 0.2.0 `.deb`, 2026-10-15; 0.4.0 `.deb`, 2026-10-28) |
| Live reload from a real editor or agent: in place, no jump, `↻` for about a second | Pass (2026-10-05) |
| Following an agent (v0.6): an agent rewriting a plan in a background tab gives it the blue `•`; showing it marks what changed, the plan's task count follows, and ticking a box while reading writes the file (an editor open on it reloads) | Pass (2026-11-05, `.deb` 0.6.0) |
| Pinned tabs (v0.7): pin a tab from its right-click menu; it moves first with a pin, in both layouts; it stays pinned after quitting and starting again; Unpin puts it back among the others | Pass (2026-11-07, `.deb` 0.7.0) |
| Copy and share (v0.7): a code block's Copy pastes into a terminal; *Copy as rich text* pastes into LibreOffice Writer with headings, bold and code; the viewer's Save as SVG… and Save as PNG… open in an image viewer; *Export to PDF…* in dark mode opens in the document viewer as a light page with no bars | Pass (2026-11-07, `.deb` 0.7.0) |
| Profile launcher (v0.7): Settings → Profile launcher → Add to applications: "galeo — <profile>" shows in the GNOME app grid and opens that profile; Remove takes it out; deleting the profile removes it | Pass (2026-11-07, `.deb` 0.7.0) |
| What's new in 0.8 (look pass): `galeo --watch <folder>` lists a new file within a second, Enter opens it and marks it opened, the title-bar button counts while the panel is closed, the watch comes back after a restart; *Open all new* asks past 20 files; *Close others* keeps pinned tabs and asks about unsaved ones, also from the tab overview; renaming a profile renames its entry in the app grid; the viewer's 100 % shows a viewBox-only SVG at 120 × 60; a followed 100 MB+ log shows a new line within about half a second; quick open with one file in two tabs keeps working; text buttons in one pill look, the main action tinted in more than one profile colour; middle dots in the window title and the app grid | Pass (2026-11-11, `.deb` 0.8.0 from `b779197`) |
| A link opened in a new tab lands on its heading (v0.8.1): middle-click `other.md#details` and `#far` in a document; each new tab opens at its heading | Pass (2026-11-12, `.deb` 0.8.1, [#57](https://github.com/SWEStash/galeo/issues/57)); the keyboard-only and Orca passes and the other desktop rows were not rerun for this patch (owner) |
| What changed on Linux in 0.9 (look pass): installing over 0.8.1 keeps its tabs (a pinned one, a split one) and a changed setting; Settings → Profile launcher reads *Adds "galeo · <name>" to your applications…*, and *Add to applications* / *Remove from applications* add and remove it in the GNOME app grid; that launcher opens galeo in its profile; nothing else looks off on Electron 45.3.2 | Pass (2026-11-13, `.deb` 0.9.0 from `592363d`, with the other desktop rows' checks and the keyboard-only and Orca passes) |
| What's new in 0.10 (look pass): with Vim keys on, the status bar's mode chip follows normal, insert and visual mode; with spell check on, a misspelt word is underlined and its right-click menu offers suggestions and *Add to dictionary*, in light and dark; nothing else looks off on Electron 45.4.1 | Pass (2026-11-19, `.deb` 0.10.0 from `7e6430c`, with the other desktop rows' checks and the keyboard-only and Orca passes) |
| What's new in 0.11 (look pass): a link to `other.md#details` lands its heading a little below the top of the view, marked for a moment; in edit mode Ctrl+U shows the rendered view of the unsaved text and stays in edit mode; the outline and the find bar close from their × buttons; Ctrl+F and Ctrl+Shift+F start from the words selected on one line; Ctrl+H while reading turns on edit mode and opens replace, asking first for a file galeo wasn't handed | Pass (2026-11-26, `.deb` 0.11.0 from `1ef99b5`, with the other desktop rows' checks and the keyboard-only and Orca passes) |
| A link to a row lands it marked, and the mark fades (v0.11.1): in a real plan, a link to an empty anchor that starts an even table row tints the row, which then fades out over about a second; a middle-clicked link does the same once its tab is shown; nothing else looks off on Electron 45.5.0 | Pass (2026-11-27, `.deb` 0.11.1 from `e4307d6`, [#79](https://github.com/SWEStash/galeo/issues/79), with the other desktop rows' checks and the keyboard-only and Orca passes) |
| What's new in 0.12 (look pass): tab groups in the bar and the side panel, dragging a tab to a group's first and last place with the group it would join tinted, and a whole group by its label; the collapsed side panel shown in full while the pointer rests on it; diffs and patches with line numbers and a header per file; notes on what you read | Pass (2026-12-11, `.deb` 0.12.0 from `ebdf003`, with the other desktop rows' checks and the keyboard-only and Orca passes) |
| What's new in 0.13 (look pass): the status bar shows where a link leads, on hover and on focus; *Copy link* in a link's right-click menu; Ctrl+click follows a link's target in the source view and edit mode; crowded tables keep names and links readable; the image viewer shows a long description in full; tooltips inside a document show and hide; nothing else looks off on Electron 45.8.2 | Pass, reported by the owner (2026-12-27, `.deb` 0.13.0, with the other desktop rows' checks and the keyboard-only and Orca passes) |
| Quick open in a real repository: dot folders listed, `node_modules` not; Ctrl+Enter opens a new window | Pass (2026-10-05) |
| Palette: F11 toggles full screen; "Toggle edit mode" only says "Press Ctrl+E" | Pass (2026-10-05) |
| Mermaid in real documents (edge labels, line breaks, subgraphs) draws, follows light/dark, and a broken one shows its error | Pass (2026-10-05, after the sanitizer fix) |
| Reader width (v0.3): Alt+= / Alt+- / Alt+0 on a long Markdown file and a `.txt`, Full width from the palette; the width comes back after a restart; Settings' measure presets move the tabs left at the setting | Pass (2026-10-20, `.deb` 0.3.0) |
| Font pickers (v0.3): the installed families are listed (monospace ones only for code), each in its face; a chosen one is the documents' font; a typed name not installed falls back | Pass (2026-10-20, `.deb` 0.3.0) |
| About galeo (v0.3) from the profile menu and from Settings shows the version | Pass (2026-10-20, `.deb` 0.3.0; 0.4.0 `.deb`, 2026-10-28) |
| `.mdx` in Files (v0.3): `xdg-mime query filetype` says `text/mdx`; *Open With* offers galeo; set as the default, a double-click opens it | Pass (2026-10-20, `.deb` 0.3.0) |
| Data and code from Files (v0.3): a `.json`, `.csv`, `.yaml` and `.ts` each offer galeo; a double-click opens JSON as a tree, CSV as a table, YAML highlighted with its key outline, TypeScript highlighted | Pass (2026-10-20, `.deb` 0.3.0) |
| A CSV with 3,000 columns (v0.3): opens at once; the wheel and touchpad scroll sideways and draw the columns; End on a cell goes to the last column, Home back; nothing freezes | Pass (2026-10-20, `.deb` 0.3.0) |
| Moving tabs (v0.3, real drags on Wayland): a tab dragged onto another window's tab bar, onto its empty part, and into a window with no tabs moves there on the first try, also back into the window it was torn off from, shown, with no "galeo is ready" notice; into another profile's window it stays there after a restart | Pass (2026-10-20; again on the 0.3.0 `.deb`) |
| Reordering tabs (v0.3): a tab dragged to another place in its own tab bar moves there | Pass (2026-10-20, `.deb` 0.3.0) |
| Tabs on the left, drags (v0.4, real drags on Wayland): a row dragged up or down the list moves there; files dropped between two rows open there; a row dragged to another profile's tab bar (tabs on top) moves there, and back into the panel; a row dropped outside every window opens a window of its own; a row dragged out over the title bar and back is not torn off; the title bar's name and empty space drag the window; the divider drags, and under 100 px collapses the panel | Pass (2026-10-28, `.deb` 0.4.0) |
| Tab overview drags (v0.4, real drags on Wayland): a card dragged before or after another moves its tab there, and the tab bar shows the new order; a card dragged over another galeo window offers nothing there (no "Open 1 file here") | Pass (2026-10-28, `.deb` 0.4.0; the first run found that a tab moved before the shown one sent the shown document back to its top, in every view: fixed in `bcd5b55`, which `tab-overview.spec` covers, and rechecked) |
| Tear-off (v0.3): a tab dragged out to the desktop, or onto another application's window, from a window of two or more gets its own window, the old one stays; a window's only tab dragged out stays; Esc outside the window tears off too; a drag starts from anywhere on a tab, also after holding the press a moment | Pass (2026-10-20; again on the 0.3.0 `.deb`) |
| A tab with unsaved changes dragged to another window keeps its text, `●` and edit mode; saving there writes the file | Pass (2026-10-19) |
| Moving tabs under X11 (unverified in development: the spike ran on Wayland only): a tab dragged onto another window's tab bar, its empty part and a window with no tabs moves there; back into the window it was torn off from; reordered in its own bar; torn off onto the desktop and onto another application's window from a window of two or more; a window's only tab stays; Esc outside the window tears off; a drag after holding the press starts | Pass (2026-11-13, X11 in Xephyr with openbox on Ubuntu 26.04, `.deb` 0.8.0; #48) |
| Installed `.deb` (Trusted Types enforced): a document with Mermaid diagrams and math draws in full, with no Trusted Types errors | Pass (2026-10-06) |
| Outline follows the scroll; Esc returns focus to the document | Pass (2026-10-05) |
| Zoom: Ctrl++ on an es-US layout; Ctrl+wheel over the document and the tab bar zooms the tab, and in the viewer zooms only the viewer | Pass (2026-10-07) |
| Tab strip overflowing: ‹ › and the wheel scroll it sideways | Pass (2026-10-07) |
| Status bar: rendered Markdown shows words and reading time, its source view adds the line count, a log shows its line count | Pass (2026-10-07) |
| Diagrams in real articles: sized to the column (a wide one scrolls sideways), ⤢ opens the viewer, one with its own colours sits on a light panel in dark mode; a pie's slices all show in dark mode | Pass (2026-10-07) |
| A document with math and diagrams draws both; a document's images open in the viewer | Pass (2026-10-07) |
| Links open on a click; Delete profile and Clear recent still work (they need real input, SR-12) | Pass (2026-10-07) |

## macOS and Windows previews (CI evidence)

The previews ([ADR-027](decisions/ADR-027-macos-windows-previews.md)) get no manual checks. Their
evidence is the Platforms workflow (`.github/workflows/platforms.yml`), run on the release candidate
and again by the release workflow on the tag. A package job runs the typecheck, the unit tests, the
build, `npm run package` and `npm run verify:package` (the fuses, ASAR integrity among them, read back from the binary; the
*Open With* types read back from the package; and a start of the packaged app that parses its
arguments). The end-to-end suite
runs in three shards on macOS arm64 and Windows x64 only, to keep a run short.

| Run | macOS arm64 (`macos-15`): package, e2e | macOS x64 (`macos-15-intel`): package | Windows x64 (`windows-2025`): package, e2e | Windows arm64 (`windows-11-arm`): package |
|---|---|---|---|---|
| Release dry run 41143442494 (2026-10-30, `b7b1c9b`; attested all ten packages) | Pass, Pass | Pass | Pass, Pass | Pass |
| 0.5.0 candidate: Platforms 41673935169 (2026-11-03, `65f4481`) | Pass, Pass | Pass | Pass, Pass | Pass |
| Release 0.5.0: release workflow 41723206000 (2026-11-03, tag `v0.5.0` on `e9c2800`; attested all ten packages) | Pass, Pass | Pass | Pass, Pass | Pass |
| 0.6.0 candidate: Platforms 42043373888 (2026-11-05, `9bf3a72`) | Pass, Fail: Shift+Option+M types a character on macOS, so the editor's way out never worked; fixed in `aa7d4ef` (Control+M), and the failed test re-run on it, 42048291129: Pass | Pass | Pass, Pass | Pass |
| Release 0.6.0: release workflow 42066951847 (2026-11-05, tag `v0.6.0` on `ef707b8`; attested all ten packages) | Pass, Pass | Pass | Pass, Pass | Pass |
| 0.7.0 candidate: Platforms 42311587698 (2026-11-06, `b05efb3`) | Pass, Fail: the context-menu key test ran on macOS, which has no such key | Pass | Fail (a profile-launcher unit test with POSIX paths), Fail: a middle click on a scrolling tab strip started autoscroll, so it didn't close the tab; tests split Windows paths and line endings wrongly; fixed in `7276525`, re-run 42314113951: Pass | Fail (the same unit test), fixed in `7276525`: Pass |
| Release 0.7.0: release workflow 42372310132 (2026-11-07, tag `v0.7.0` on `9d88621`; attested all ten packages) | Pass, Pass | Pass | Pass, Pass | Pass |
| 0.8.0 candidate: release dry run 43119467749 (2026-11-11, `b779197`; Linux x64 and arm64 too, the arm64 job with the end-to-end suite; attested all 12 packages) | Pass, Pass | Pass | Pass, Pass (one test passed on its retry: `windows.spec` Ctrl+N / Ctrl+Shift+W, the app slow to quit, [#46](https://github.com/SWEStash/galeo/issues/46)) | Pass |
| 0.8.1 candidate: Platforms 43234156554 (2026-11-12, `37e3f8d`; the two macOS arm64 jobs re-run after GitHub had no runner for them) | Pass, Pass | Pass | Pass, Pass | Pass |
| 0.9.0 candidate: release dry run 43479414419 (2026-11-13, `592363d`; Linux x64 and arm64 too, the `.rpm` files signed and checked; the three macOS arm64 jobs re-run after GitHub had no runner for them; attested all 14 packages) | Pass, Pass | Pass | Pass, Pass (one test passed on its retry: `windows.spec` Ctrl+N / Ctrl+Shift+W, [#46](https://github.com/SWEStash/galeo/issues/46)) | Pass |
| 0.13.0 candidate: Platforms 52030593638 (2026-12-26, `344b6df`; the three macOS arm64 jobs re-run after GitHub had no runner for them) | Pass, Pass (one test passed on its retry: `open-file.spec`, the contrast check of the + menu) | Pass | Pass, Pass | Pass |
