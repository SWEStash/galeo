// Verifies a packaged build in release/ (SR-08): the fuses read back from the binary match
// packaging/fuses.mjs, the check notices a flipped fuse, and the packaged app starts and parses
// its arguments. Playwright can't drive the packaged app: its fuses refuse --inspect.
import { FuseV1Options, FuseVersion, flipFuses, getCurrentFuseWire } from '@electron/fuses';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { FUSES } from '../packaging/fuses.mjs';
import { ASSOCIATED_EXTENSIONS, macDocumentTypeProblems, regValue, WINDOWS_COMMAND_MARK, WINDOWS_PROG_ID } from './lib/associations.mjs';
import { desktopEntryProblems } from './lib/desktop-entry.mjs';
import { fuseMismatches } from './lib/fuses.mjs';
import { MAN_PAGES } from './lib/man-pages.mjs';
import { rpmScriptProblems } from './lib/rpm-scripts.mjs';

const RELEASE = path.resolve(import.meta.dirname, '../release');

/** The binary that carries the fuses, the entry point a user starts, and the resources folder. */
function packagedApp() {
  if (process.platform === 'linux') {
    // The build for this machine's architecture (electron-builder: `linux-unpacked` is x64, `linux-arm64-unpacked` arm64).
    const dir = path.join(RELEASE, process.arch === 'arm64' ? 'linux-arm64-unpacked' : 'linux-unpacked');
    return { fuses: path.join(dir, 'galeo-bin'), entry: path.join(dir, 'galeo'), resources: path.join(dir, 'resources') };
  }
  if (process.platform === 'darwin') {
    // The build for this machine's architecture (electron-builder: `mac` is x64, `mac-arm64`
    // arm64), so the arm64 app's renewed ad-hoc signature is exercised on arm64 runners.
    const dir = process.arch === 'arm64' ? 'mac-arm64' : 'mac';
    if (!readdirSync(RELEASE).includes(dir)) throw new Error(`no ${dir} build in release/`);
    const app = path.join(RELEASE, dir, 'galeo.app');
    return {
      fuses: app,
      entry: path.join(app, 'Contents', 'MacOS', 'galeo'),
      resources: path.join(app, 'Contents', 'Resources'),
    };
  }
  const dir = path.join(RELEASE, process.arch === 'arm64' ? 'win-arm64-unpacked' : 'win-unpacked');
  return { fuses: path.join(dir, 'galeo.exe'), entry: path.join(dir, 'galeo.exe'), resources: path.join(dir, 'resources') };
}

const failures = [];
const { fuses, entry, resources } = packagedApp();

/**
 * Problems with the man pages (#136) a package carries: each must be its page in packaging/linux, gzipped.
 * `read(member)` gives a file of the package's payload, by its installed path, or null.
 */
function manPageProblems(read) {
  return MAN_PAGES.flatMap(({ source, installed }) => {
    const page = read(`.${installed}`);
    let text = null;
    try {
      text = page && gunzipSync(page);
    } catch {
      // Reported below.
    }
    return text?.equals(readFileSync(path.resolve(import.meta.dirname, '..', source))) ? [] : [`${installed} is not ${source}, gzipped`];
  });
}

// A release bundle must not carry the performance harness hooks (builds made with GALEO_PERF=1).
const asar = readFileSync(path.join(resources, 'app.asar'));
if (asar.includes('GALEO_PERF_OUT')) {
  failures.push('bundle: built with GALEO_PERF=1 (perf hooks present); rebuild without it');
} else {
  console.log('bundle: no perf hooks');
}

// The About dialog's notices (docs/dependencies.md "Licence notices to ship"): the packages' terms
// and the fonts' OFL in the bundle, Chromium's and Electron's licences beside the app (Linux and
// Windows; the macOS preview's app bundle keeps them elsewhere).
const besideApp = process.platform === 'darwin' ? [] : ['LICENSES.chromium.html', 'LICENSE.electron.txt'];
const missingNotices = [
  ...['react-aria-components', 'Apache License', 'SIL OPEN FONT LICENSE', 'Kevin Atkinson'].filter((text) => !asar.includes(text)).map((text) => `"${text}" not in the bundle`),
  ...besideApp.filter((file) => !existsSync(path.join(resources, '..', file))).map((file) => `${file} not packaged`),
];
if (missingNotices.length) failures.push(...missingNotices.map((problem) => `notices: ${problem}`));
else console.log('notices: packages, fonts, Chromium and Electron licences');

// The spell-check dictionary (#52) ships in the Linux packages, unchanged.
if (process.platform === 'linux') {
  const shipped = path.join(resources, 'dictionaries', 'en-US-10-2.bdic');
  const source = path.resolve(import.meta.dirname, '../assets/dictionaries/en-US/en-US-10-2.bdic');
  if (!existsSync(shipped)) failures.push('dictionary: en-US-10-2.bdic not packaged');
  else if (!readFileSync(shipped).equals(readFileSync(source))) failures.push('dictionary: the packaged en-US-10-2.bdic differs from assets/');
  else console.log('dictionary: en-US-10-2.bdic packaged');
}

// The .deb's AppArmor profile must grant user namespaces to the Electron binary itself, not to
// the wrapper in front of it (ADR-009).
if (process.platform === 'linux') {
  let profile = '';
  try {
    profile = readFileSync(path.join(resources, 'apparmor-profile'), 'utf8');
  } catch {
    failures.push('apparmor: no profile in the package (is the deb target built?)');
  }
  if (profile.includes('"/opt/galeo/galeo-bin"')) console.log('apparmor: profile names galeo-bin');
  else if (profile) failures.push('apparmor: the profile does not name /opt/galeo/galeo-bin');
}

// The .deb's desktop entry: files after `--`, the MIME types, the window class, the New Window action.
if (process.platform === 'linux') {
  // The newest .deb: release/ can still hold older builds.
  const deb = readdirSync(RELEASE)
    .filter((name) => name.endsWith('.deb'))
    .sort((a, b) => statSync(path.join(RELEASE, b)).mtimeMs - statSync(path.join(RELEASE, a)).mtimeMs)[0];
  if (!deb) failures.push('desktop entry: no .deb in release/ (is the deb target built?)');
  else {
    const extracted = spawnSync('sh', ['-c', `dpkg-deb --fsys-tarfile "$1" | tar -xO ./usr/share/applications/galeo.desktop`, 'sh', path.join(RELEASE, deb)], { encoding: 'utf8' });
    const problems = extracted.status === 0 ? desktopEntryProblems(extracted.stdout) : [`not readable (${extracted.stderr.trim()})`];
    if (problems.length) failures.push(...problems.map((problem) => `desktop entry: ${problem}`));
    else console.log('desktop entry: files after --, MIME types, window class, icon, New Window');

    const debMember = (member) => {
      const result = spawnSync('sh', ['-c', 'dpkg-deb --fsys-tarfile "$1" | tar -xO "$2"', 'sh', path.join(RELEASE, deb), member]);
      return result.status === 0 ? result.stdout : null;
    };
    const manProblems = manPageProblems(debMember);
    if (manProblems.length) failures.push(...manProblems.map((problem) => `man pages: ${problem}`));
    else console.log('man pages: galeo.1 and gal.1 in the .deb');

    // galeo's own icon, not electron-builder's default: in the hicolor theme, and the one the
    // window and the AppImage launcher use.
    const icon = readFileSync(path.resolve(import.meta.dirname, '../packaging/icons/png/256x256.png'));
    const themed = spawnSync('sh', ['-c', `dpkg-deb --fsys-tarfile "$1" | tar -xO ./usr/share/icons/hicolor/256x256/apps/galeo.png`, 'sh', path.join(RELEASE, deb)]);
    let resourceIcon = null;
    try {
      resourceIcon = readFileSync(path.join(resources, 'icon.png'));
    } catch {
      // Reported below.
    }
    if (themed.status !== 0 || !icon.equals(themed.stdout)) failures.push("icon: the .deb's 256x256 hicolor icon is not packaging/icons/png/256x256.png");
    else if (!resourceIcon?.equals(icon)) failures.push('icon: resources/icon.png is not packaging/icons/png/256x256.png');
    else console.log("icon: galeo's own, in the hicolor theme and in resources");

    // The MDX type: in resources (the AppImage launcher reads it there), copied in by postinst, removed by postrm.
    const mime = readFileSync(path.resolve(import.meta.dirname, '../packaging/linux/galeo-mime.xml'));
    let resourceMime = null;
    try {
      resourceMime = readFileSync(path.join(resources, 'mime.xml'));
    } catch {
      // Reported below.
    }
    const script = (name) => spawnSync('sh', ['-c', `dpkg-deb --ctrl-tarfile "$1" | tar -xO ./${name}`, 'sh', path.join(RELEASE, deb)], { encoding: 'utf8' }).stdout;
    const target = '/usr/share/mime/packages/galeo.xml';
    if (!resourceMime?.equals(mime)) failures.push('mime: resources/mime.xml is not packaging/linux/galeo-mime.xml');
    else if (!script('postinst').includes(`cp -f '/opt/galeo/resources/mime.xml' '${target}'`)) failures.push(`mime: postinst doesn't copy it to ${target}`);
    else if (!script('postrm').includes(`rm -f '${target}'`)) failures.push(`mime: postrm doesn't remove ${target}`);
    else console.log('mime: the MDX type in resources, installed and removed by the .deb');

    // The apt repository's key (ADR-029): in resources, copied to where sources entries name it, removed only with galeo.
    const key = readFileSync(path.resolve(import.meta.dirname, '../packaging/linux/galeo-archive-keyring.asc'));
    let resourceKey = null;
    try {
      resourceKey = readFileSync(path.join(resources, 'galeo-archive-keyring.asc'));
    } catch {
      // Reported below.
    }
    const keyring = '/usr/share/keyrings/galeo-archive-keyring.asc';
    if (!resourceKey?.equals(key)) failures.push('apt key: resources/galeo-archive-keyring.asc is not packaging/linux/galeo-archive-keyring.asc');
    else if (!script('postinst').includes(`cp -f '/opt/galeo/resources/galeo-archive-keyring.asc' '${keyring}'`)) failures.push(`apt key: postinst doesn't copy it to ${keyring}`);
    else if (!/^\s*purge\) rm -f '\/usr\/share\/keyrings\/galeo-archive-keyring\.asc' ;;$/m.test(script('postrm')) || script('postrm').split(keyring).length !== 2) {
      failures.push(`apt key: postrm doesn't remove ${keyring} on purge only`);
    } else console.log('apt key: in resources, installed to /usr/share/keyrings, removed only on purge');
  }
}

// The .rpm (ADR-036, a preview built where CI asks for it): galeo's own scripts, desktop entry and icon.
// GALEO_VERIFY_RPM=1 (CI) makes a missing .rpm a failure; elsewhere it's skipped.
if (process.platform === 'linux') {
  const { version } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../package.json'), 'utf8'));
  const rpm = `galeo-${version}.${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}.rpm`;
  const file = path.join(RELEASE, rpm);
  if (!existsSync(file)) {
    if (process.env.GALEO_VERIFY_RPM === '1') failures.push(`rpm: no ${rpm} in release/`);
    else console.log(`rpm: no ${rpm} built (skipped; CI builds it)`);
  } else if (spawnSync('rpm', ['--version']).status !== 0) {
    if (process.env.GALEO_VERIFY_RPM === '1') failures.push(`rpm: ${rpm} is built, but the rpm tool isn't installed to check it`);
    else console.log(`rpm: ${rpm} not checked (no rpm tool here; CI checks it)`);
  } else {
    const scripts = spawnSync('rpm', ['-qp', '--scripts', file], { encoding: 'utf8' });
    const problems = scripts.status === 0 ? rpmScriptProblems(scripts.stdout) : [`scripts not readable (${scripts.stderr.trim()})`];
    if (problems.length) failures.push(...problems.map((problem) => `rpm: ${problem}`));
    else console.log('rpm: scripts link gal, install the key and MDX type, and remove only on erase');

    const payload = (member) => spawnSync('sh', ['-c', `rpm2cpio "$1" | cpio -i --quiet --to-stdout "$2"`, 'sh', file, member], { maxBuffer: 1 << 26 });
    const entry = payload('./usr/share/applications/galeo.desktop');
    const entryProblems = entry.status === 0 ? desktopEntryProblems(entry.stdout.toString('utf8')) : [`not readable (${entry.stderr.toString().trim()})`];
    if (entryProblems.length) failures.push(...entryProblems.map((problem) => `rpm desktop entry: ${problem}`));
    else console.log('rpm desktop entry: files after --, MIME types, window class, icon, New Window');

    const rpmManProblems = manPageProblems((member) => {
      const result = payload(member);
      return result.status === 0 && result.stdout.length ? result.stdout : null;
    });
    if (rpmManProblems.length) failures.push(...rpmManProblems.map((problem) => `rpm man pages: ${problem}`));
    else console.log('rpm man pages: galeo.1 and gal.1');

    const icon = readFileSync(path.resolve(import.meta.dirname, '../packaging/icons/png/256x256.png'));
    const themed = payload('./usr/share/icons/hicolor/256x256/apps/galeo.png');
    if (themed.status !== 0 || !icon.equals(themed.stdout)) failures.push("rpm icon: the 256x256 hicolor icon is not packaging/icons/png/256x256.png");
    else console.log("rpm icon: galeo's own, in the hicolor theme");
  }
}

// macOS "Open With": the document types galeo views, never as their default app.
if (process.platform === 'darwin') {
  const plist = spawnSync('plutil', ['-convert', 'json', '-o', '-', path.join(fuses, 'Contents', 'Info.plist')], { encoding: 'utf8' });
  const problems = plist.status === 0 ? macDocumentTypeProblems(JSON.parse(plist.stdout)) : [`Info.plist not readable (${plist.stderr.trim()})`];
  if (problems.length) failures.push(...problems.map((problem) => `associations: ${problem}`));
  else console.log(`associations: ${ASSOCIATED_EXTENSIONS.length} extensions, as a viewer, never the default`);
}
if (process.platform === 'darwin') {
  const { version } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../package.json'), 'utf8'));
  const missing = ['dmg', 'zip'].map((ext) => `galeo-${version}-${process.arch}.${ext}`).filter((file) => !existsSync(path.join(RELEASE, file)));
  if (missing.length) failures.push(...missing.map((file) => `macos: no ${file} in release/`));
  else console.log(`macos: galeo-${version}-${process.arch}.dmg and .zip`);
  if (existsSync(path.join(resources, 'gal'))) console.log('launcher: gal in Resources, for the galeo command');
  else failures.push('launcher: no gal in Resources (Settings → Install command-line launcher needs it)');
}

// Windows: the installer and the portable build for this architecture; on CI, the installer's
// "Open with" entries, read back from the registry after a silent per-user install and gone after
// the uninstall. Elsewhere that part is skipped: it would install galeo for whoever runs the check.
if (process.platform === 'win32') {
  const { version } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../package.json'), 'utf8'));
  const setup = path.join(RELEASE, `galeo-${version}-${process.arch}-setup.exe`);
  const portable = path.join(RELEASE, `galeo-${version}-${process.arch}-portable.exe`);
  const missing = [setup, portable].filter((file) => !existsSync(file));
  if (missing.length) failures.push(...missing.map((file) => `windows: no ${path.basename(file)} in release/`));
  else console.log(`windows: ${path.basename(setup)} and ${path.basename(portable)}`);
  if (!missing.includes(setup)) {
    if (process.env.CI) {
      failures.push(...windowsAssociationProblems(setup).map((problem) => `associations: ${problem}`));
      failures.push(...windowsCommandProblems(setup).map((problem) => `galeo.cmd: ${problem}`));
      failures.push(...windowsShortcutProblems(setup).map((problem) => `profile shortcuts: ${problem}`));
    } else console.log('associations, galeo.cmd, profile shortcuts: skipped outside CI (the checks install galeo for this user)');
  }
}

/** Installs galeo silently for this user, checks its "Open with" entries, uninstalls it and checks they're gone. */
function windowsAssociationProblems(setup) {
  const classes = 'HKCU\\Software\\Classes';
  const query = (key, ...args) => spawnSync('reg', ['query', key, ...args], { encoding: 'utf8' });
  const listed = (ext) => regValue(query(`${classes}\\.${ext}\\OpenWithProgids`).stdout, WINDOWS_PROG_ID) !== null;
  const problems = [];
  const install = spawnSync(setup, ['/S'], { timeout: 180_000 });
  if (install.status !== 0) return [`the silent install failed (${install.status ?? install.error?.message})`];
  const command = regValue(query(`${classes}\\${WINDOWS_PROG_ID}\\shell\\open\\command`, '/ve').stdout, '(Default)');
  const exe = /^"([^"]+\\galeo\.exe)" -- "%1"$/.exec(command ?? '')?.[1];
  if (!exe) problems.push(`${WINDOWS_PROG_ID} must open "<galeo.exe>" -- "%1", got ${command}`);
  for (const ext of ASSOCIATED_EXTENSIONS) {
    if (!listed(ext)) problems.push(`.${ext} doesn't list ${WINDOWS_PROG_ID} in OpenWithProgids`);
    if (regValue(query(`${classes}\\.${ext}`, '/ve').stdout, '(Default)') === WINDOWS_PROG_ID) problems.push(`galeo is the default app for .${ext}`);
  }
  if (!problems.length) console.log(`associations: ${ASSOCIATED_EXTENSIONS.length} extensions in "Open with", files after --, never the default`);
  if (!exe) return problems;
  // The uninstaller hands over to a copy of itself and returns at once: wait for the entries to go.
  spawnSync(path.win32.join(path.win32.dirname(exe), 'Uninstall galeo.exe'), ['/S'], { timeout: 180_000 });
  const deadline = Date.now() + 120_000;
  while (query(`${classes}\\${WINDOWS_PROG_ID}`).status === 0 && Date.now() < deadline) spawnSync('ping', ['-n', '2', '127.0.0.1']);
  const left = [query(`${classes}\\${WINDOWS_PROG_ID}`).status === 0 && WINDOWS_PROG_ID, ...ASSOCIATED_EXTENSIONS.filter(listed).map((ext) => `.${ext}`)].filter(Boolean);
  if (left.length) problems.push(`the uninstall left ${left.join(', ')}`);
  else console.log('associations: the uninstall removed them');
  return problems;
}

/**
 * The uninstaller deletes the `galeo` command Settings installed, and only that (#47): one install and
 * uninstall with galeo's `galeo.cmd` in place, which must go, then one with someone else's, which must stay.
 */
function windowsCommandProblems(setup) {
  const bin = path.win32.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WindowsApps');
  const command = path.win32.join(bin, 'galeo.cmd');
  const ours = ['@echo off', WINDOWS_COMMAND_MARK, '"C:\\galeo\\galeo.exe" --galeo-command -- %*', ''].join('\r\n');
  const theirs = ['@echo off', 'rem Some other galeo.', 'echo hello', ''].join('\r\n');
  mkdirSync(bin, { recursive: true });
  const problems = [];
  for (const [content, wanted] of [[ours, 'removed'], [theirs, 'kept']]) {
    writeFileSync(command, content);
    const problem = installAndUninstall(setup);
    if (problem) return [...problems, problem];
    const left = existsSync(command);
    if (wanted === 'removed' && left) problems.push("the uninstall left galeo's galeo.cmd");
    else if (wanted === 'kept' && !left) problems.push("the uninstall deleted a galeo.cmd that wasn't galeo's");
    else if (wanted === 'kept' && readFileSync(command, 'utf8') !== content) problems.push("the uninstall changed a galeo.cmd that wasn't galeo's");
    else console.log(`galeo.cmd: ${wanted === 'removed' ? "galeo's removed" : 'a foreign one kept'} by the uninstall`);
  }
  rmSync(command, { force: true });
  return problems;
}

/**
 * The uninstaller removes galeo's profile shortcuts from the Start menu (#40) and nothing else: one that runs the
 * installed galeo.exe with --profile goes; one running it without --profile, and one running another program, stay.
 */
function windowsShortcutProblems(setup) {
  const programs = path.win32.join(process.env.APPDATA ?? '', 'Microsoft', 'Windows', 'Start Menu', 'Programs');
  const shortcuts = {
    ours: path.win32.join(programs, 'galeo · Verify.lnk'),
    plain: path.win32.join(programs, 'galeo verify plain.lnk'),
    theirs: path.win32.join(programs, 'galeo · Theirs.lnk'),
  };
  // WScript.Shell, as the uninstaller reads them; values reach PowerShell as environment variables.
  const make = (file, target, args) =>
    spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$l = (New-Object -ComObject WScript.Shell).CreateShortcut($env:LNK); $l.TargetPath = $env:TARGET; $l.Arguments = $env:ARGS; $l.Save()'], {
      env: { ...process.env, LNK: file, TARGET: target, ARGS: args },
      timeout: 60_000,
    }).status === 0;
  const problem = installAndUninstall(setup, (exe) => {
    const made = [make(shortcuts.ours, exe, '--profile verify'), make(shortcuts.plain, exe, ''), make(shortcuts.theirs, 'C:\\Windows\\System32\\notepad.exe', '--profile verify')];
    return made.every(Boolean) ? null : 'could not write the test shortcuts';
  });
  const problems = problem ? [problem] : [];
  if (!problem) {
    if (existsSync(shortcuts.ours)) problems.push("the uninstall left galeo's profile shortcut");
    if (!existsSync(shortcuts.plain)) problems.push('the uninstall deleted a shortcut to galeo without --profile');
    if (!existsSync(shortcuts.theirs)) problems.push("the uninstall deleted another program's shortcut");
    if (problems.length === 0) console.log("profile shortcuts: galeo's removed by the uninstall, the others kept");
  }
  for (const file of Object.values(shortcuts)) rmSync(file, { force: true });
  return problems;
}

/**
 * A silent per-user install, then a silent uninstall, waiting until the app's folder is gone; a problem, or null.
 * `between`, given the installed galeo.exe, runs before the uninstall and may return a problem.
 */
function installAndUninstall(setup, between = (_exe) => null) {
  const install = spawnSync(setup, ['/S'], { timeout: 180_000 });
  if (install.status !== 0) return `the silent install failed (${install.status ?? install.error?.message})`;
  const query = spawnSync('reg', ['query', `HKCU\\Software\\Classes\\${WINDOWS_PROG_ID}\\shell\\open\\command`, '/ve'], { encoding: 'utf8' });
  const exe = /^"([^"]+\\galeo\.exe)" /.exec(regValue(query.stdout, '(Default)') ?? '')?.[1];
  if (!exe || !existsSync(exe)) return `no galeo.exe found after the install (${exe})`;
  const before = between(exe);
  if (before) return before;
  // The uninstaller hands over to a copy of itself and returns at once: wait for it to finish.
  spawnSync(path.win32.join(path.win32.dirname(exe), 'Uninstall galeo.exe'), ['/S'], { timeout: 180_000 });
  const deadline = Date.now() + 120_000;
  while (existsSync(exe) && Date.now() < deadline) spawnSync('ping', ['-n', '2', '127.0.0.1']);
  // The uninstall step runs before the files go; a moment more for the uninstaller to exit.
  spawnSync('ping', ['-n', '3', '127.0.0.1']);
  return existsSync(exe) ? `the uninstall left ${exe}` : null;
}

const mismatches = fuseMismatches(await getCurrentFuseWire(fuses), FUSES);
if (mismatches.length) failures.push(...mismatches.map((m) => `fuses: ${m}`));
else console.log(`fuses: all ${Object.keys(FUSES).length} as expected in ${path.relative(RELEASE, fuses)}`);

// The check must notice a flipped fuse, on a copy of the binary.
const scratch = mkdtempSync(path.join(tmpdir(), 'galeo-fuses-'));
try {
  const copy = path.join(scratch, path.basename(fuses));
  cpSync(fuses, copy, { recursive: true, verbatimSymlinks: true });
  await flipFuses(copy, { version: FuseVersion.V1, [FuseV1Options.RunAsNode]: true });
  const flipped = fuseMismatches(await getCurrentFuseWire(copy), FUSES);
  if (flipped.includes('RunAsNode is enabled, expected disabled')) console.log('fuses: a flipped fuse is detected');
  else failures.push(`fuses: flipping RunAsNode went unnoticed (${JSON.stringify(flipped)})`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

// Smoke test: the packaged app runs its own code (from the asar). The arguments pass the Linux
// launcher's checks but not the app's, so the app itself must answer.
const home = mkdtempSync(path.join(tmpdir(), 'galeo-smoke-'));
try {
  const smokeEnv = {
    ...process.env,
    XDG_CONFIG_HOME: path.join(home, 'config'),
    XDG_STATE_HOME: path.join(home, 'state'),
    XDG_CACHE_HOME: path.join(home, 'cache'),
  };
  const result = spawnSync(entry, ['--profile', 'a', '--profile', 'b'], { encoding: 'utf8', timeout: 60_000, env: smokeEnv });
  if (result.status === 2 && result.stderr.includes('galeo: --profile given twice')) {
    const relaunched = result.stderr.includes('setuid_sandbox_host');
    console.log(`smoke: the packaged app parsed its arguments${relaunched ? ' (after the sandbox-unavailable relaunch)' : ''}`);
  } else {
    failures.push(`smoke: expected exit 2 and "--profile given twice", got ${result.status}: ${result.stderr.slice(-500)}`);
  }

  // --help and --version (#136): answered by the packaged app, through the Linux launcher, opening nothing.
  const { version } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, '../package.json'), 'utf8'));
  // The packaged Windows app's standard output starts with a blank line (`\r\n`) before galeo writes.
  const ask = (flag) => {
    const result = spawnSync(entry, [flag], { encoding: 'utf8', timeout: 60_000, env: smokeEnv });
    return { ...result, stdout: result.stdout.replace(/^\r?\n/, '') };
  };
  const help = ask('--help');
  const shown = ask('--version');
  if (help.status !== 0 || !help.stdout.startsWith('Usage: galeo ')) failures.push(`help: expected exit 0 and the usage, got ${help.status}: ${help.stdout.slice(0, 200)}${help.stderr.slice(-300)}`);
  else if (shown.status !== 0 || shown.stdout !== `galeo ${version}\n`) failures.push(`version: expected exit 0 and "galeo ${version}", got ${shown.status}: ${shown.stdout}${shown.stderr.slice(-300)}`);
  else console.log(`help: --help prints the usage and --version "galeo ${version}"`);
} finally {
  rmSync(home, { recursive: true, force: true });
}

if (failures.length) {
  for (const failure of failures) console.error(`✗ ${failure}`);
  process.exit(1);
}
