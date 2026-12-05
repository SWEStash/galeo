# JSON

**JSON** opens as a **tree** with its top level shown, in the source view's colours. Ctrl+U switches to the
source.

![A JSON file shown as a tree](../../site/screenshots/json-tree.png)

- ↑/↓ move between nodes, → opens a node (or steps into it), ← closes it (or steps out); a click focuses a
  node, its arrow or a double-click opens or closes it.
- *Expand all nodes*, *Collapse all nodes* and *Copy JSON path* (`$.items[3].name`) are in the palette, and in
  the document's right-click menu.
- Find (Ctrl+F) works in the source view.

JSON that doesn't parse opens as source, with a banner saying where it breaks and the cursor there; JSON over
10 MB (or 200,000 values, or nested over 1,000 deep) opens as source.

JSON Lines (`.jsonl`, `.ndjson`) open in the source view, highlighted ([Logs and code](logs-and-code.md)).
