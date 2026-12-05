# Installing galeo

galeo is released for Linux on x86_64 and, from 0.8.0, arm64, as a `.deb` package and an AppImage, on the
[releases page](https://github.com/SWEStash/galeo/releases), and the `.deb` through galeo's own apt
repository. From 0.9.0 there is an `.rpm` too, with a dnf repository, as a preview ([Fedora](#fedora-preview)). galeo never checks for updates itself: installed from the repository, it gets each release
with `sudo apt update && sudo apt upgrade`.

## Ubuntu and Debian (Ubuntu 24.04 and later)

The commands are on the website, [install](https://swestash.github.io/galeo/#install), under
*Ubuntu, Debian*: they download the repository's key, add a sources file for galeo's apt repository and
install galeo from it. On an arm64 machine (from galeo 0.8.0), the sources file says `Architectures: arm64`.
The key's fingerprint is `0240 8BDA 7C32 5856 C770 3ED4 716D B0EB 162F 5629`; compare it with
`gpg --show-keys /usr/share/keyrings/galeo-archive-keyring.asc`. Installing galeo replaces the
downloaded key with the one in the package, which keeps it up to date. The repository holds the
latest release only; older ones stay on the releases page.

To install a downloaded `.deb` instead (the last step under *Ubuntu, Debian* on the website), for instance after
[checking it](#checking-a-download), run `sudo apt install ./galeo_<version>_amd64.deb` (or `_arm64.deb`).

Adding the sources file afterwards turns on updates: from galeo 0.5.1 the package has already
put the key in place.

Up to galeo 0.7, removing galeo (`sudo apt remove galeo`) also deletes the repository's key while the
sources file stays, so installing it again fails with `NO_PUBKEY 8D6C14A47CC81C1B` (and may then ask for
an older package that is gone). Download the key again (the website's first command), then
`sudo apt update && sudo apt install galeo`. From galeo 0.8, only `sudo apt purge galeo` deletes the key.

Either way, it installs galeo in `/opt/galeo`, puts `galeo` and the shorter `gal` on your `PATH` (it leaves
alone a `gal` command that belongs to another package), adds galeo to *Open With* for Markdown,
MDX, text, log, JSON, YAML, TOML, CSV and TSV files and source code (it adds an MDX file type, since
Ubuntu takes `.mdx` for a game ROM), and installs the AppArmor profile Chromium's sandbox needs on
Ubuntu.
`sudo apt remove galeo` removes it and keeps the repository's key, so installing it again works.
`sudo apt purge galeo` deletes the key too: delete `/etc/apt/sources.list.d/galeo.sources` as well, or
`apt update` reports the missing key. Your settings and sessions stay in your home folder.

## Fedora (preview)

From galeo 0.9, releases carry an `.rpm` for x86_64 and aarch64, and galeo's dnf repository serves it.
It is a preview: CI installs and starts it on Fedora, and nobody checks it by hand. The commands are on
the website, [install](https://swestash.github.io/galeo/#install), under *Fedora*: they download the
repository's key to `/etc/pki/rpm-gpg/RPM-GPG-KEY-galeo`, add `/etc/yum.repos.d/galeo.repo`, and install galeo;
`sudo dnf upgrade` then brings each release. dnf asks you to accept the key the first time; its
fingerprint is apt's, `0240 8BDA 7C32 5856 C770 3ED4 716D B0EB 162F 5629`. dnf checks both the
repository's signature and each package's.

To install a downloaded `.rpm` instead, run `sudo dnf install ./galeo-<version>.x86_64.rpm` (or `.aarch64.rpm`);
without the repository, updates don't come by themselves.

It installs what the `.deb` does, apart from the AppArmor profile, which Fedora doesn't need for
Chromium's sandbox. `sudo dnf remove galeo` removes it and keeps the key, which the `.repo` file names;
delete `/etc/yum.repos.d/galeo.repo` and the key as well to stop using the repository.

## From source

*From source* on the website builds the packages with `npm run package` and installs the `.deb` you built,
so you get what the release's `.deb` sets up, the AppArmor profile included: on Ubuntu 24.04 and later
Chromium's sandbox starts only for the installed app, so `npm start` from the checkout lands on the
*sandbox unavailable* window. A package you build isn't attested and gets no updates from the repository;
[development](../development.md) covers working on galeo itself.

## The AppImage

For other distributions: make `galeo-<version>-<arch>.AppImage` (`x86_64` or `arm64`)
executable and run it. To get the `galeo` command and a desktop entry, open Settings (Ctrl+,) and choose
**Install command-line launcher**: it writes `~/.local/bin/galeo` and an entry in your
applications, both pointing at that AppImage, and the MDX file type in `~/.local/share/mime`.
**Uninstall command-line launcher**, beside it, removes them again (a file galeo didn't write
stays, and the message names it), so deleting the AppImage afterwards leaves nothing behind.

On Ubuntu 24.04 and later the AppImage can't start Chromium's sandbox, which needs an AppArmor
profile only the `.deb` provides. galeo then shows why and offers **Quit** or
**Run without sandbox**; a window running without it says *Unsandboxed* for as long as it runs.
Prefer the `.deb` there.

## macOS and Windows previews

From galeo 0.5, releases also carry macOS and Windows builds. They are previews: checked by CI, but
unsigned and unsupported. Only the Linux packages are official.

- **macOS** (x64 and Apple silicon): a `.dmg` and a `.zip`. Drag galeo to Applications. Being
  unsigned, the first start is refused: open **System Settings → Privacy & Security** and choose
  **Open Anyway** under the message about galeo.
- **Windows** (x64 and Arm): `galeo-<version>-<arch>-setup.exe` installs galeo for your user
  only, and `galeo-<version>-<arch>-portable.exe` runs without installing. SmartScreen warns about
  an unknown publisher: choose **More info → Run anyway**.

Both add galeo to *Open With* (*Open with* in Explorer) for Markdown, MDX, text, log, JSON (and
JSON Lines), YAML, TOML, CSV, PSV and TSV files, never as their default app; the portable build adds nothing. For the
`galeo` command, choose **Install command-line launcher** in Settings (Ctrl+, or Cmd+,):

- on macOS it writes `~/.local/bin/galeo`, which macOS doesn't put on your `PATH` by itself; add
  `export PATH="$HOME/.local/bin:$PATH"` to `~/.zshrc` if the shell doesn't find it. Start galeo
  from Applications first: from the disk image or Downloads it runs from a temporary copy, and
  Settings says so;
- on Windows it writes `galeo.cmd` to `%LOCALAPPDATA%\Microsoft\WindowsApps`, which is on your
  `PATH` already. For the portable build the command runs the `.exe` where you keep it.

**Uninstall command-line launcher** removes the command again. On Windows, uninstalling galeo removes
it too, unless the file is no longer the one galeo wrote.

## Checking a download

Each release has a `SHA256SUMS` file. In the folder you downloaded to:

```sh
sha256sum --ignore-missing -c SHA256SUMS
```

Each package also carries a GitHub artifact attestation, which proves it was built by this
repository's release workflow from the tagged commit. With the [GitHub CLI](https://cli.github.com/)
2.49 or later (Ubuntu's own `gh` package may be older; GitHub's apt repository has the current one):

```sh
gh attestation verify galeo_<version>_amd64.deb --repo SWEStash/galeo
```

If galeo doesn't start, see [Troubleshooting](troubleshooting.md).
