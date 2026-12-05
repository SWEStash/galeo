# Troubleshooting

- **"Sandbox unavailable" at startup**: Chromium's sandbox needs a permission Ubuntu grants only
  through the AppArmor profile the `.deb` installs. The AppImage can't have one: install the
  `.deb`, or run the AppImage unsandboxed for that launch (the window says so while it runs).
- **`NO_PUBKEY 8D6C14A47CC81C1B` when installing again** (galeo 0.7 and older): removing galeo deleted the
  repository's key. See [Ubuntu and Debian](install.md#ubuntu-and-debian-ubuntu-2404-and-later).
- **`Fontconfig warning: We will not regenerate the cache…`** in the terminal: another app with a
  newer Fontconfig (for example Chrome 154) left cache files galeo's older one doesn't read.
  It's harmless and costs no measurable startup time. Deleting the `*.cache-10` and `*.cache-11`
  links in `~/.cache/fontconfig` silences it until that app writes them again.
- **`vaInitialize failed: unknown libva error`** in the terminal: Chromium looking for a hardware
  video decoder. galeo plays no video; it's harmless.
- **A document renders as source with a banner**, or a window shows a notice instead of a document: see
  [When a document can't be shown](reading.md#when-a-document-cant-be-shown).
- **A settings file is wrong**: galeo keeps using the last valid settings and says which file
  ([Settings](settings.md#where-galeo-keeps-its-files)).

Anything else: [open an issue](https://github.com/SWEStash/galeo/issues).
