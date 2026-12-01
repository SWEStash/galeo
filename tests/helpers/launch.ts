import { spawnSync, type ChildProcess, type SpawnSyncReturns } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';
import electronBinary from 'electron';
import { describeProcesses, processesOf } from '../../scripts/lib/windows-processes.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
/** How long the app may take to quit when a test closes it. */
const QUIT_MS = 10_000;

export interface LaunchedApp {
  app: ElectronApplication;
  window: Page;
  /** The isolated home: `config`, `state` and `cache` are its XDG directories. */
  home: string;
  close: () => Promise<void>;
}

export interface LaunchOptions {
  /** Extra environment variables for the app. */
  env?: Record<string, string>;
  /** Run this instead of the Electron binary (for example a wrapper that traces it). */
  executablePath?: string;
  /** Use this home (from `tempHome`) instead of a fresh one; the caller removes it. */
  home?: string;
}

/**
 * The app's folders under a test home: XDG on Linux; on macOS and Windows the app moves its app
 * data under the home itself (`GALEO_TEST_HOME`, unpackaged runs only).
 */
export function appDirs(home: string): { config: string; state: string; cache: string } {
  if (process.platform === 'linux') {
    return { config: path.join(home, 'config', 'galeo'), state: path.join(home, 'state', 'galeo'), cache: path.join(home, 'cache', 'galeo') };
  }
  const config = path.join(home, 'AppData', 'galeo');
  const cache = process.platform === 'win32' ? path.join(home, 'Local', 'galeo', 'Cache') : path.join(home, 'Library', 'Caches', 'galeo');
  return { config, state: path.join(config, 'State'), cache };
}

/**
 * Removes a test home. On Windows a killed app's child processes can hold its files for a while
 * after it exits; when they still do after the retries, the folder is left in the temp folder with
 * a warning rather than failing a test whose own checks passed.
 */
export function removeTempHome(home: string): void {
  try {
    rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  } catch (error) {
    if (process.platform !== 'win32' || (error as NodeJS.ErrnoException).code !== 'EPERM') throw error;
    console.warn(`left ${home}: ${(error as Error).message}; still running: ${running()}`);
  }
}

/** A fresh isolated home, for tests that write config first or restart the app on the same one. */
export function tempHome(): string {
  return mkdtempSync(path.join(tmpdir(), 'galeo-e2e-'));
}

/**
 * Starts the built app (`npm run build` first) with isolated XDG config/state/cache directories,
 * and returns it with its first window.
 */
export async function launchApp(args: string[] = [], options: LaunchOptions = {}): Promise<LaunchedApp> {
  const home = options.home ?? tempHome();
  const removeHome = () => {
    if (!options.home) removeTempHome(home);
  };
  let app: ElectronApplication;
  let window: Page;
  try {
    app = await electron.launch({
      args: ['.', ...args],
      chromiumSandbox: true,
      // Playwright emulates a light `prefers-color-scheme` by default; the app must see the real one.
      colorScheme: null,
      ...(options.executablePath ? { executablePath: options.executablePath } : {}),
      cwd: ROOT,
      env: { ...homeEnv(home), ...options.env },
    });
    window = await app.firstWindow();
  } catch (error) {
    removeHome();
    throw error;
  }
  // A runner's first launch can take seconds to draw its first frame, and until then nothing that
  // waits for a frame runs: overlays don't hand focus back, for one (#105). Tests start once the
  // window draws, as a person would.
  try {
    await window.evaluate(() => new Promise<void>((drawn) => requestAnimationFrame(() => drawn())));
  } catch (error) {
    await app.close().catch(() => undefined);
    removeHome();
    throw error;
  }
  // The end of the app's own output, to say what it was doing if it won't quit.
  let output = '';
  const keep = (chunk: Buffer) => {
    output = (output + chunk.toString()).slice(-4000);
  };
  // Kept from the start: Playwright's app.process() throws once the app is closed.
  const child = app.process();
  child.stdout?.on('data', keep);
  child.stderr?.on('data', keep);
  return {
    app,
    window,
    home,
    close: async () => {
      try {
        // A test that killed the app only waits for it to go: closing a killed app can wait for
        // the test's whole time on Windows.
        const gone = () => child.exitCode !== null || child.signalCode !== null;
        if (killed.has(child) || child.killed) {
          if (!gone()) await new Promise((exited) => child.once('exit', exited));
          return;
        }
        const quit = app.close().then(() => true);
        quit.catch(() => {});
        if (!(await Promise.race([quit, new Promise<false>((late) => setTimeout(() => late(false), QUIT_MS))]))) {
          if (process.platform === 'win32') console.warn(`not gone after ${QUIT_MS / 1000} s, still running: ${running()}`);
          killProcess(child);
          // Node says so when the main process's JavaScript has ended: the app quit, and only its process
          // stayed, waiting on Playwright's debugger connection (seen on Windows).
          if (output.includes('Debugger ending')) console.warn(`the app quit, but its process stayed ${QUIT_MS / 1000} s: killed`);
          else throw new Error(`the app did not quit within ${QUIT_MS / 1000} s; its last output:\n${output}`);
        }
      } finally {
        // On Windows the app's child processes can keep its output pipes open after it exits, and an
        // open pipe would keep the test worker from finishing: stop listening and stop waiting on them.
        for (const pipe of [child.stdout, child.stderr]) {
          pipe?.off('data', keep);
          (pipe as { unref?: () => void } | null)?.unref?.();
        }
        removeHome();
      }
    },
  };
}

/** Every Electron process still running on Windows (#45, #46), so a warning can say what held on. */
function running(): string {
  return describeProcesses(processesOf([String(electronBinary)])) || 'none';
}

/** Apps a test ended with killApp: close() then only waits for them to go. */
const killed = new WeakSet<ChildProcess>();

/**
 * Ends the app at once, as a crash would. On Windows killing main alone leaves its child processes
 * running, holding the test home's files and keeping the test worker from finishing, so the whole
 * tree goes (only while main is still alive: its process id could be reused once it has gone).
 */
export function killApp(app: ElectronApplication): void {
  killProcess(app.process());
}

function killProcess(child: ChildProcess): void {
  killed.add(child);
  if (child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32' && child.pid !== undefined) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else child.kill('SIGKILL');
}

/**
 * Launches the app again on `home` while it runs there, as `galeo` would from a terminal in `cwd`:
 * it hands its arguments to the running instance and exits. Returns once it has.
 */
export function launchSecond(home: string, args: string[], options: { cwd?: string } = {}): SpawnSyncReturns<Buffer> {
  return spawnSync(electronBinary as unknown as string, [ROOT, ...args], { cwd: options.cwd ?? ROOT, timeout: 15_000, env: homeEnv(home) });
}

function homeEnv(home: string): Record<string, string> {
  return {
    ...(process.env as Record<string, string>),
    XDG_CONFIG_HOME: path.join(home, 'config'),
    XDG_STATE_HOME: path.join(home, 'state'),
    XDG_CACHE_HOME: path.join(home, 'cache'),
    // Launchers (a profile's included) go to the user's applications folder: the test's own, never the real one.
    XDG_DATA_HOME: path.join(home, 'data'),
    GALEO_TEST_HOME: home,
    // Chromium's own log on stderr, so a Windows app that won't quit says what it was doing (close()).
    ...(process.platform === 'win32' ? { ELECTRON_ENABLE_LOGGING: '1' } : {}),
  };
}
