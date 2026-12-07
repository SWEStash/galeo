# The command line

The `galeo` command opens files in galeo, starting it if it isn't running. The `.deb` and `.rpm` also install
`gal`, a shorter name for the same command; the AppImage, macOS and Windows get the command from Settings
([Installing galeo](install.md)).

```sh
galeo [options] [--] [file[:line[:column]] | file#heading]...
```

Flags can go anywhere before `--`; an unknown one is refused:

```sh
galeo notes.md plan.md
galeo --new-window plan.md          # a new window instead of the last one used
galeo --profile acme plan.md        # the "acme" profile (created on first use)
galeo --watch reports/              # list what arrives in reports/
galeo -- -odd-name.md               # after --, everything is a file
galeo plan.md:42                    # at line 42
galeo src/app.ts:42:7               # at line 42, column 7
galeo plan.md#next-steps            # at a heading, as a link to it lands
```

| Option | What it does |
|---|---|
| `--new-window` | Opens the files in a new window instead of the last one used |
| `--profile NAME` | Opens them in that profile's last window, starting the profile if it isn't running; creates the profile on first use ([Profiles](profiles.md)) |
| `--watch DIR` | Watches the folder and lists what arrives in it ([Watching a folder](watching-a-folder.md)) |
| `--no-sandbox` | Starts without Chromium's sandbox, for this launch only ([Troubleshooting](troubleshooting.md)) |
| `-h`, `--help` | Prints a short usage and exits, opening nothing |
| `--version` | Prints galeo's version and exits |
| `--` | Everything after it is a file, even when it starts with `-` |

With the `.deb` or the `.rpm`, `man galeo` (or `man gal`) has the same in a terminal.

## Opening at a place

A line opens the source view with the caret on it, and the rendered view at the block that holds
it. The place works with a running galeo too, and moves a tab that's already open. A file whose
name really ends in `:42` opens as itself when it exists.

## With no files

`galeo` with no files brings the last window used forward (or opens an empty one).

Which window the files go to is in [Opening files](opening-files.md#which-window-a-file-goes-to).
