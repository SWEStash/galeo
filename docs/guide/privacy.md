# Privacy

galeo makes no network connections: remote images show as a placeholder with their host, and
links to the web open in your browser only when you click them. Documents can't run scripts.

What that means elsewhere in galeo:

- **Updates**: galeo never checks for updates itself; your package manager brings them
  ([Installing galeo](install.md)).
- **Git**: *Compare with last commit* runs the `git` on your `PATH` only to read the committed file, and never
  fetches anything ([Following changes](following-changes.md)).
- **Spell check** downloads nothing: on Linux galeo ships its dictionary, and macOS and Windows use the system's
  ([Editing](editing.md#vim-keys-and-spell-check)).
- **Fonts**: the font pickers list the system's fonts through fontconfig, without any network
  ([Settings](settings.md)).
- **MDX**: nothing in an `.mdx` file runs ([Markdown and MDX](markdown.md#mdx)).
- **Copy as rich text** pastes the document into another app, which may load the document's web images; galeo
  never does ([Markdown and MDX](markdown.md#copying-and-exporting)).
- **A watched folder**: the list comes from file names and times; the only files galeo reads without being asked
  are the Markdown files in the list, up to 1 MB each, for their task counts ([Watching a folder](watching-a-folder.md)).
- **Unsaved text** that comes back after a crash is kept in memory only, never in a file of galeo's own
  ([Editing](editing.md#saving)).

Your settings, sessions and caches stay in your home folder ([Settings](settings.md#where-galeo-keeps-its-files)).
The [threat model](../security/threat-model.md) has the full security design.
