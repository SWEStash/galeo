# Markdown and MDX

galeo renders GitHub-style Markdown: code, math, Mermaid diagrams and callouts, and front matter as a list of
fields. Ctrl+U shows the source, and Ctrl+\ shows both side by side ([Reading](reading.md#views)).

<picture>
  <source srcset="../../site/screenshots/markdown-dark.png" media="(prefers-color-scheme: dark)">
  <img src="../../site/screenshots/markdown-light.png" alt="A Markdown plan rendered in galeo, with 2 of 4 tasks counted in the status bar">
</picture>

## Task boxes

- **Tick task boxes**: click a task box (or press Space on it) to tick or untick it; galeo writes
  the file at once, keeping its encoding and line endings, and doesn't mark your tick as a change.
  If the file changed on disk meanwhile, nothing is written: tick again once it shows.
- **Task progress**: a plan with task items (`- [ ]`, `- [x]`) shows how many are done in
  the status bar ("7 of 12 tasks"), and the outline shows each heading's own count ("2/5").

In edit mode, ticking a box changes the editor's text instead ([Editing](editing.md#task-boxes)).

## Links

A link to a file that doesn't exist has a wavy red underline and says "File not
found"; the marks are checked again whenever the document changes.

## Tables

In a table with many columns, names in inline code and links that show a URL or a path stay on one line up to
32 characters, and longer ones wrap. Columns of long text keep a readable width; after that the table
scrolls sideways.

## Diagrams, math and images

Math is typeset with the document (KaTeX); Mermaid diagrams draw as you
scroll towards them. A diagram that can't be drawn (a syntax error, or over 200 edges) shows its
error and its source. A diagram too wide for the column scrolls sideways; its ⤢ button (shown
on hover, or reached with Tab) opens it in a viewer: + and − or the wheel zoom, drag or the
arrow keys pan, 0 fits it, 1 shows it at 100 %, Esc closes. Images open in the same viewer: click
one, or use its ⤢ button (a linked image follows its link on click; icons don't offer it). When an image's
description is too long for the viewer's bar, **More** shows all of it and **Less** hides it again. In dark mode, a diagram that sets
its own colours is drawn as written, on a light panel. In the viewer, **Save as SVG…** or **Save as
PNG…** saves the diagram where you choose.

Remote images show as a placeholder with their host: galeo never loads them ([Privacy](privacy.md)).

## Copying and exporting

- **Copy**: a code block's copy button (at its corner, on hover or with Tab) copies its code; *Copy
  as rich text* (palette, or the document's right-click menu) copies the whole rendered document, to
  paste with its formatting into another editor (which may load the document's web images).
- **Export to PDF…** (palette, or the right-click menu) saves the rendered document as a PDF where
  you choose: the document alone, in the light theme, ready to print or send.

## MDX

**MDX articles** (`.mdx`) render like Markdown, and nothing in them runs: imports and exports
are hidden, a component shows as a dashed box labelled with its tag and props, with its content
inside, and `{expressions}` show as code (comment-only ones are hidden). Lowercase HTML tags work
as in Markdown. A syntax error opens the file as source with a banner naming the line; in split
while editing, the last good preview stays with *Preview paused*.

## Styling

A custom CSS file can restyle documents: see [Settings and custom CSS](settings.md).
