# CSV and TSV

**CSV and TSV** open as a **table**: the header row stays in view, rows are numbered, and each
cell shows its full value as a tooltip. `.psv` files open as tables, and *Show as table* in the
palette shows any other text file as one.

![A CSV file shown as a table](../../site/screenshots/csv-table.png)

- **Moving**: arrow keys move between cells, Home/End to a row's ends,
  Ctrl+Home/End to the table's (on macOS Cmd+Home/End, and Cmd+arrows to the first or last row and
  the row's ends).
- **Separator and header**: the separator is found from the first lines (comma, semicolon, tab
  or pipe), and the first row is taken as the header: the **Table options** in the status bar (or
  the palette's *Table separator: …* and *First row is a header*) change either for that tab, and
  it keeps them; Settings has the defaults.
- **The text**: Ctrl+U shows the text, and
  Ctrl+\ puts the table beside it (in edit mode the table follows your typing). Find (Ctrl+F)
  works in the source view.
- **Big files**: past a million
  rows the table shows the first ones and says how many there are. A file over 100 MB opens as
  source with **Show as table** (up to 256 MB); a big table may take a few seconds.
