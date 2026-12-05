# Settings and custom CSS

Settings (Ctrl+,) apply to all profiles or to the current one only, as the switch at the top
says.

- **Measure**, the reading column's width, is Narrow (60 characters), Normal (72), Wide (100),
  Full width, or Custom (40 to 200); in a settings file it is a number or `"full"`. galeo 0.2 reads a
  file with `"full"` as invalid and keeps its last valid settings. A tab can differ from it for a while
  ([Reading](reading.md#size-and-width)).
- The **prose and code fonts** are
  pickers: the fonts galeo ships first, then the families installed on the system (monospace ones
  for code, listed by fontconfig without any network), each drawn in its own face, with a sample
  line under the field; any other family name can still be typed.
- **Editing** has *Vim keys* and *Spell check* ([Editing](editing.md#vim-keys-and-spell-check)).
- **About galeo** (the version, the
  licence and the notices of what galeo ships) is at the end of Settings, in the profile menu and in the
  palette.

## Where galeo keeps its files

| What | Where |
|---|---|
| Settings for all profiles, and their custom CSS | `~/.config/galeo/settings.json`, `custom.css` |
| A profile's own settings and custom CSS | `~/.config/galeo/profiles/<id>/profile.json`, `custom.css` |
| Sessions and recent files | `~/.local/state/galeo/` |
| Caches | `~/.cache/galeo/` |

On macOS the config folder is `~/Library/Application Support/galeo/`, sessions are in its `State`
folder and caches in `~/Library/Caches/galeo/`; on Windows they are `%APPDATA%\galeo\`, its
`State` folder and `%LOCALAPPDATA%\galeo\Cache\`.

Hand edits to these files apply at once. A file left invalid is not overwritten: galeo keeps
using the last valid settings and says which file is wrong.

Builds before 0.2 kept these files under another name, and 0.2 doesn't carry them over: it starts
with default settings and an empty session.

## Custom CSS

A `custom.css` beside the settings file restyles documents, for every profile or for one.
[Document styling](../design/document-styling.md) lists the CSS variables and classes a custom CSS can rely on.
