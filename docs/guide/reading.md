# Reading

How to move around a document and change how it shows. Each file type has its own page:
[Markdown and MDX](markdown.md), [JSON](json.md), [CSV and TSV](tables.md), [diffs](diffs.md),
[logs and code](logs-and-code.md).

## Views

- **Ctrl+U** switches a Markdown, JSON or diff file between rendered (or tree) and source; **Alt+Z**
  toggles wrapping.
- **Split view** (Markdown, MDX, CSV and TSV): Ctrl+\ shows the source on the left and the rendered view on the
  right; scrolling either keeps the other on the same block. Drag the divider, or focus it and use
  the arrow keys; double-click or Home puts it back at half. Ctrl+\ again goes back to the view
  you had; Ctrl+U goes to the rendered view. A window narrower than about 700 px shows one view
  until it widens. A tab keeps its split and divider across restarts.

![A Markdown plan in split view while editing, the source on the left and the rendered view on the right](../../site/screenshots/split-edit.png)

## Finding your way

- **Find** (Ctrl+F, starting from the text selected on one line), **go to line** (Ctrl+G, also on
  macOS), **outline** (Ctrl+Shift+O); each closes with Esc or its × button. Go to line works in the
  source view, the rendered view (the block holding the line), and the diff and table views.
- Every command by name is in the **palette** (Ctrl+Shift+P).
- To search every open tab at once, see [Find in all tabs](tabs-and-windows.md#find-in-all-tabs).

## Size and width

- **Zoom** per tab (Ctrl++ or Ctrl+= / Ctrl+- / Ctrl+0, or Ctrl and the wheel).
- **Reader width** per tab: Alt++ or Alt+= widens the reading column of Markdown and `.txt` by
  8 characters, Alt+- narrows it (40 to 200), Alt+0 puts it back to the setting; **Full width** in
  the palette uses the whole window (run it again to go back). The status bar shows a tab's width
  only while it differs from the setting, and a tab keeps it across restarts. A tab left at the
  setting follows it when the setting changes.

## The status bar and menus

- **Status bar**: the path (click to copy it or reveal it in Files), the view (click for a menu of
  the views, Wrap and the outline), the encoding, the
  line count (in the source view) and, for Markdown and `.txt`, the word count and reading time. A
  log has a **Follow** button; a click on the zoom or the reader width puts it back.
  Markdown counts its prose only: code blocks, math, diagrams and front matter aren't words.
- Point at a link, or reach it with Tab, and the status bar shows **where it leads** in place of the path
  (with the status bar hidden, the document's bottom-left corner does).
- The document's **right-click menu** has Back, Forward, Find…, Reload, Edit (or Save while editing),
  a JSON tree's Expand all, Collapse all and Copy JSON path, and the file's entries below. On a link it starts with **Copy link**: the
  URL of a web link, or the full path of the file a link names.
- **Open with default app** (in the palette, or the right-click menu) hands the file to the app your system uses for it. It
  isn't offered for programs and launchers, and on macOS and Windows only for known document types:
  images, PDF, office documents, audio and video, and the text formats galeo reads.

## When a document can't be shown

- **Large or slow documents**: Markdown or MDX over 5 MB, or that takes more than 2 s to render, opens as
  source with a banner; **Render anyway** renders it (and waits up to a minute). A render still
  going after 5 s offers **Cancel** under the loading lines: the source shows at once.
- **A document that crashed the window**, or an error galeo's page can't go on from: the window
  comes back with its tabs, and that tab shows a notice instead of rendering again. *Try again*
  renders it; *Open as source* shows its text. A window that crashes 3 times within a minute stops
  reloading and says so: *Try again* brings its tabs back, *Close window* closes it.
