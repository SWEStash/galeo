import { describe, expect, it } from 'vitest';
import { InputCredits } from '../../../src/core/documents/input-credits';
import { SelectionGrants } from '../../../src/core/documents/selections';
import { FolderWatches } from '../../../src/core/watch/watches';
import type { WindowIpcEvent } from '../../../src/main/ipc/register';
import { watchHandlers } from '../../../src/main/watch/handlers';
import { extractReferences } from '../../../src/shared/markdown/references';
import type { WatchState } from '../../../src/shared/watch';
import { FakeClock, FakeFileSystem, FakeFileWatcher } from '../../helpers/fakes';

const from = (id: number) => ({ sender: { id } }) as WindowIpcEvent;

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
}

function setup(answer: string | null = '/home/me/reports', confirm = true) {
  let n = 0;
  const clock = new FakeClock(1_000);
  const fs = new FakeFileSystem({ '/home/me/reports/.keep.md': '', '/home/me/other/x.md': '', '/home/me/a-file.md': '' });
  const watcher = new FakeFileWatcher();
  const tabs = new Map<number, string[]>();
  const sent: [number, WatchState | null][] = [];
  const times: number[] = [];
  const changed: number[] = [];
  /** What the reader last saw of each file (ADR-040). */
  const seen = new Map<string, string>();
  const watches = new FolderWatches({
    fs,
    watcher,
    clock,
    grants: new SelectionGrants(() => `id-${++n}`),
    home: '/home/me',
    exclude: () => [],
    tabs: (window) => tabs.get(window) ?? [],
    send: (window, state) => {
      sent.push([window, state]);
      times.push(clock.now());
    },
    changed: (window) => void changed.push(window),
    facts: {
      read: async (path) => new TextDecoder().decode(await fs.readFile(path, { maxBytes: 1024 * 1024 })),
      count: async (text, format) => {
        const found = extractReferences(text, format);
        return { done: found.done, total: found.tasks.length };
      },
      lastSeen: async (_window, path) => seen.get(path) ?? null,
    },
  });
  const input = new InputCredits(() => 0);
  const opened: [number, readonly string[], boolean][] = [];
  const placed: [number, { path: string; line: number | null }[]][] = [];
  const asked: number[] = [];
  const confirmed: [number, number][] = [];
  const handlers = watchHandlers({
    watches,
    input,
    askFolder: async (window) => {
      asked.push(window);
      return answer;
    },
    confirmMany: async (window, count) => {
      confirmed.push([window, count]);
      return confirm;
    },
    open: (window, paths, newWindow) => {
      opened.push([window, paths, newWindow]);
      tabs.set(window, [...(tabs.get(window) ?? []), ...paths]);
      watches.tabsChanged(window);
    },
    openAt: (window, files) => void placed.push([window, files]),
  });
  /** A file arrives in the watched folder, and the panel's next update goes out. */
  const arrive = async (path: string, text = 'x') => {
    fs.write(path, text);
    const slash = path.lastIndexOf('/');
    watcher.emitFolder(path.slice(0, slash), { kind: 'entry', name: path.slice(slash + 1) });
    clock.advance(300);
    await flush();
    clock.advance(300);
  };
  const last = () => sent.at(-1)![1];
  /** Entry facts are read after an update goes out (ADR-042): the next update carries them. */
  const settle = async () => {
    await flush();
    clock.advance(300);
    await flush();
  };
  return { handlers, watches, input, opened, placed, seen, settle, asked, confirmed, sent, times, changed, arrive, last, tabs, watcher, clock, fs };
}

describe('watchHandlers (ADR-034)', () => {
  it('watches the folder main asked for, and shows it from home, its panel open', async () => {
    const { handlers, input, asked, last, changed, watches, clock } = setup();
    input.received(1);
    await handlers['watch.choose']([], from(1));
    expect(asked).toEqual([1]);
    expect(last()).toMatchObject({ status: 'starting', panel: true });
    clock.advance(250);
    expect(last()).toMatchObject({ shown: '~/reports', name: 'reports', status: 'watching', panel: true, entries: [] });
    expect(changed).toContain(1);
    expect(watches.saved(1)).toEqual({ folder: '/home/me/reports', panel: true });
  });

  it('asks for a folder only on real input, and a cancelled dialog changes nothing', async () => {
    const { handlers, asked, sent } = setup(null);
    await expect(handlers['watch.choose']([], from(1))).rejects.toThrow('no input');
    expect(asked).toEqual([]);
    const cancelled = setup(null);
    cancelled.input.received(1);
    await cancelled.handlers['watch.choose']([], from(1));
    expect(cancelled.asked).toEqual([1]);
    expect(sent).toEqual([]);
    expect(cancelled.sent).toEqual([]);
  });

  it('opens an entry by its id, in the window or a new one, and marks it opened', async () => {
    const { handlers, input, opened, arrive, last } = setup();
    input.received(1);
    await handlers['watch.choose']([], from(1));
    await arrive('/home/me/reports/review.md');
    const entry = last()!.entries[0]!;
    expect(entry).toMatchObject({ name: 'review.md', folder: '', kind: 'new', opened: false });
    expect(entry).not.toHaveProperty('path');
    input.received(1);
    await handlers['watch.open']([entry.id, true], from(1));
    expect(opened).toEqual([[1, ['/home/me/reports/review.md'], true]]);
    expect((await handlers['watch.state']([], from(1)))!.entries[0]).toMatchObject({ opened: true });
  });

  it('refuses an open without input, an id never offered, and another window’s id', async () => {
    const { handlers, input, opened, arrive, last } = setup();
    input.received(1);
    await handlers['watch.choose']([], from(1));
    await arrive('/home/me/reports/review.md');
    const { id } = last()!.entries[0]!;
    await expect(handlers['watch.open']([id, false], from(1))).rejects.toThrow('no input');
    input.received(1);
    await expect(handlers['watch.open'](['/home/me/a-file.md', false], from(1))).rejects.toThrow('not offered');
    input.received(2);
    await expect(handlers['watch.open']([id, false], from(2))).rejects.toThrow('not offered');
    expect(opened).toEqual([]);
  });

  it('opens all new entries oldest first, leaving out the opened ones', async () => {
    const { handlers, input, opened, arrive, tabs, watches } = setup();
    input.received(1);
    await handlers['watch.choose']([], from(1));
    await arrive('/home/me/reports/a.md');
    await arrive('/home/me/reports/b.md');
    await arrive('/home/me/reports/c.md');
    tabs.set(1, ['/home/me/reports/b.md']);
    watches.tabsChanged(1);
    input.received(1);
    await handlers['watch.openAllNew']([], from(1));
    expect(opened).toEqual([[1, ['/home/me/reports/a.md', '/home/me/reports/c.md'], false]]);
    input.received(1);
    await handlers['watch.openAllNew']([], from(1));
    expect(opened).toHaveLength(1);
  });

  it('checks each entry again when opened: one swapped for a link out of the folder is refused or left out', async () => {
    const { handlers, input, opened, arrive, last, fs } = setup();
    input.received(1);
    await handlers['watch.choose']([], from(1));
    await arrive('/home/me/reports/a.md');
    await arrive('/home/me/reports/b.md');
    const a = last()!.entries.find((entry) => entry.name === 'a.md')!;
    fs.symlink('/home/me/reports/a.md', '/home/me/a-file.md');
    input.received(1);
    await expect(handlers['watch.open']([a.id, false], from(1))).rejects.toThrow('not offered');
    input.received(1);
    await handlers['watch.openAllNew']([], from(1));
    expect(opened).toEqual([[1, ['/home/me/reports/b.md'], false]]);
  });

  it('asks before opening more than 20 new entries at once; no opens nothing', async () => {
    const run = async (confirm: boolean, count: number) => {
      const { handlers, input, opened, arrive, confirmed } = setup('/home/me/reports', confirm);
      input.received(1);
      await handlers['watch.choose']([], from(1));
      for (let i = 0; i < count; i++) await arrive(`/home/me/reports/n${i}.md`);
      input.received(1);
      await handlers['watch.openAllNew']([], from(1));
      return { opened: opened.flatMap(([, paths]) => paths).length, confirmed };
    };
    expect(await run(false, 20)).toEqual({ opened: 20, confirmed: [] });
    expect(await run(false, 21)).toEqual({ opened: 0, confirmed: [[1, 21]] });
    expect(await run(true, 21)).toEqual({ opened: 21, confirmed: [[1, 21]] });
  });

  it('counts an entry for a file already open in a tab as opened when it arrives', async () => {
    const { handlers, input, arrive, last, tabs } = setup();
    tabs.set(1, ['/home/me/reports/live.md']);
    input.received(1);
    await handlers['watch.choose']([], from(1));
    await arrive('/home/me/reports/live.md');
    expect(last()!.entries[0]).toMatchObject({ name: 'live.md', opened: true });
  });

  it('stops: the window hears null, its ids stop counting, the session forgets the folder', async () => {
    const { handlers, input, arrive, last, watches, watcher } = setup();
    input.received(1);
    await handlers['watch.choose']([], from(1));
    await arrive('/home/me/reports/review.md');
    const { id } = last()!.entries[0]!;
    await handlers['watch.stop']([], from(1));
    expect(last()).toBeNull();
    expect(watches.saved(1)).toBeNull();
    expect(watcher.watchedFolders()).toEqual([]);
    input.received(1);
    await expect(handlers['watch.open']([id, false], from(1))).rejects.toThrow('not offered');
  });

  it('keeps the panel state for the session, and one folder per window', async () => {
    const { handlers, input, watches, watcher } = setup();
    input.received(1);
    await handlers['watch.choose']([], from(1));
    handlers['watch.panel']([false], from(1));
    expect(watches.saved(1)).toEqual({ folder: '/home/me/reports', panel: false });
    await watches.start(1, '/home/me/other');
    expect(watcher.watchedFolders()).toEqual(['/home/me/other']);
    watches.closeWindow(1);
    expect(watcher.watchedFolders()).toEqual([]);
  });

  it('restores a saved folder only while it is still a folder (SR-17)', async () => {
    const { watches, watcher } = setup();
    await watches.restore(1, { folder: '/home/me/gone', panel: true });
    await watches.restore(2, { folder: '/home/me/a-file.md', panel: true });
    expect(watches.saved(1)).toBeNull();
    expect(watches.saved(2)).toBeNull();
    await watches.restore(3, { folder: '/home/me/reports', panel: false });
    expect(watches.saved(3)).toEqual({ folder: '/home/me/reports', panel: false });
    expect(watches.state(3)).toMatchObject({ panel: false, entries: [] });
    expect(watcher.watchedFolders()).toEqual(['/home/me/reports']);
  });

  it('sends at most one update per window every 250 ms', async () => {
    const { handlers, input, times, clock, fs, watcher } = setup();
    input.received(1);
    await handlers['watch.choose']([], from(1));
    for (let i = 0; i < 20; i++) {
      fs.write(`/home/me/reports/r${i}.md`, 'x');
      watcher.emitFolder('/home/me/reports', { kind: 'entry', name: `r${i}.md` });
      clock.advance(50);
      await flush();
    }
    clock.advance(1_000);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(250);
    expect(times.length).toBeLessThanOrEqual(1 + Math.ceil(2_000 / 250));
  });

  it('counts a Markdown entry\'s tasks as the page does, and follows edits on disk (ADR-042)', async () => {
    const { handlers, input, arrive, last, settle } = setup();
    input.received(1);
    await handlers['watch.choose']([], from(1));
    await arrive('/home/me/reports/plan.md', '- [x] one\n- [ ] two\n\n```\n- [ ] in code\n```\n');
    await arrive('/home/me/reports/notes.txt', '- [ ] not Markdown');
    await settle();
    expect(last()!.entries.find((entry) => entry.name === 'plan.md')).toMatchObject({ tasks: { done: 1, total: 2 }, unread: false });
    expect(last()!.entries.find((entry) => entry.name === 'notes.txt')).toMatchObject({ tasks: null });
    await arrive('/home/me/reports/plan.md', '- [x] one\n- [x] two\n');
    await settle();
    expect(last()!.entries.find((entry) => entry.name === 'plan.md')!.tasks).toEqual({ done: 2, total: 2 });
  });

  it('counts nothing in an entry swapped for a link out of the folder (SR-12, ADR-042)', async () => {
    const { handlers, input, last, settle, fs, watcher, clock } = setup();
    input.received(1);
    await handlers['watch.choose']([], from(1));
    fs.write('/home/me/secret.md', '- [x] one\n- [ ] two\n');
    // Listed while inside; swapped before its facts are read.
    fs.write('/home/me/reports/todo.md', 'x');
    watcher.emitFolder('/home/me/reports', { kind: 'entry', name: 'todo.md' });
    clock.advance(300);
    await flush();
    fs.symlink('/home/me/reports/todo.md', '/home/me/secret.md');
    await settle();
    expect(last()!.entries.find((entry) => entry.name === 'todo.md')).toMatchObject({ tasks: null, unread: false });
  });

  it('marks an opened entry changed since read until the reader sees its text, and opens those at their first change', async () => {
    const { handlers, input, arrive, last, seen, watches, tabs, placed, settle } = setup();
    input.received(1);
    await handlers['watch.choose']([], from(1));
    tabs.set(1, ['/home/me/reports/plan.md']);
    seen.set('/home/me/reports/plan.md', 'one\ntwo\n');
    await arrive('/home/me/reports/plan.md', 'one\nTWO\n');
    await settle();
    expect(last()!.entries[0]).toMatchObject({ name: 'plan.md', opened: true, unread: true });

    input.received(1);
    await handlers['watch.openAllChanged']([], from(1));
    expect(placed).toEqual([[1, [{ path: '/home/me/reports/plan.md', line: 2 }]]]);

    seen.set('/home/me/reports/plan.md', 'one\nTWO\n');
    watches.seenChanged('/home/me/reports/plan.md');
    await settle();
    expect(last()!.entries[0]).toMatchObject({ unread: false });
    input.received(1);
    await handlers['watch.openAllChanged']([], from(1));
    expect(placed).toHaveLength(1);
  });

  it('marks an entry read before changed since read even with its tab closed, a change having made it unopened', async () => {
    const { handlers, input, last, seen, settle, arrive } = setup();
    input.received(1);
    await handlers['watch.choose']([], from(1));
    seen.set('/home/me/reports/old.md', 'before');
    await arrive('/home/me/reports/old.md', 'after');
    await settle();
    expect(last()!.entries[0]).toMatchObject({ name: 'old.md', opened: false, unread: true });
  });
});
