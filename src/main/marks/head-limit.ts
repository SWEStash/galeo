/** How many `git show` a window may run at once (SR-19). */
const PER_WINDOW = 4;

interface WindowRuns {
  running: number;
  /** Runs waiting for a place, oldest first. */
  waiting: (() => void)[];
  /** Each tab's run, waiting or running, with the file it is for. */
  tabs: Map<string, { file: string; result: Promise<unknown> }>;
}

/**
 * Limits the processes a page can start by asking for the last commit's text (SR-19): one run per tab,
 * whose result a repeat call meanwhile shares, and a few across the window, the others waiting their
 * turn. A tab that moved to another file waits for its run to end, then runs for that file.
 */
export function limitHead<T>(head: (file: string) => Promise<T>) {
  const windows = new Map<number, WindowRuns>();

  const run = async (runs: WindowRuns, file: string): Promise<T> => {
    if (runs.running < PER_WINDOW) runs.running += 1;
    else await new Promise<void>((go) => runs.waiting.push(go));
    try {
      return await head(file);
    } finally {
      // The place passes straight to the next in line, or is given up.
      const next = runs.waiting.shift();
      if (next) next();
      else runs.running -= 1;
    }
  };

  return async (window: number, tab: string, file: string): Promise<T> => {
    for (;;) {
      const current = windows.get(window)?.tabs.get(tab);
      if (!current) break;
      if (current.file === file) return current.result as Promise<T>;
      await current.result.catch(() => {});
    }
    const runs = windows.get(window) ?? { running: 0, waiting: [], tabs: new Map() };
    windows.set(window, runs);
    const result = run(runs, file).finally(() => {
      runs.tabs.delete(tab);
      if (runs.tabs.size === 0) windows.delete(window);
    });
    runs.tabs.set(tab, { file, result });
    return result;
  };
}
