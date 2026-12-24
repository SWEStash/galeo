import { describe, expect, it, vi } from 'vitest';
import { TabRegistry } from '../../../src/core/tabs/registry';
import type { WindowIpcEvent } from '../../../src/main/ipc/register';
import { marksHandlers } from '../../../src/main/marks/handlers';
import type { HeadBytes } from '../../../src/main/adapters/git-head';

const from = (id: number) => ({ sender: { id } }) as WindowIpcEvent;
const decode = (bytes: Uint8Array, encoding: string) => new TextDecoder(encoding).decode(bytes);

function setup(found: HeadBytes = { kind: 'none', reason: 'not-repo' }) {
  let n = 0;
  const records = new TabRegistry(() => `t${++n}`);
  const kept = new Map<string, string>();
  const store = { write: vi.fn(async (file: string, text: string) => void kept.set(file, text)), read: vi.fn(async (file: string) => kept.get(file) ?? null) };
  const head = vi.fn(async () => found);
  const handlers = marksHandlers({ records, store: (window) => (window === 1 ? store : null), head, decode });
  return { records, store, head, handlers };
}

describe('marksHandlers', () => {
  it("keeps and gives back what was seen of the tab's file, by the path main holds", async () => {
    const { records, store, handlers } = setup();
    const { id } = records.open('/d/plan.md', 1);
    await handlers['marks.seen']([id, 'seen text'], from(1));
    expect(store.write).toHaveBeenCalledWith('/d/plan.md', 'seen text');
    expect(await handlers['marks.lastSeen']([id], from(1))).toBe('seen text');
  });

  it('says when a last-seen text was kept, so the watch panel can follow', async () => {
    const onSeen = vi.fn();
    let n = 0;
    const records = new TabRegistry(() => `t${++n}`);
    const store = { write: vi.fn(async () => {}), read: vi.fn(async () => null) };
    const handlers = marksHandlers({ records, store: () => store, head: vi.fn(), decode, onSeen });
    const { id } = records.open('/d/plan.md', 1);
    await handlers['marks.seen']([id, 'text'], from(1));
    await vi.waitFor(() => expect(onSeen).toHaveBeenCalledWith('/d/plan.md'));
  });

  it("refuses another window's tab", async () => {
    const { records, handlers } = setup();
    const { id } = records.open('/d/plan.md', 1);
    expect(() => handlers['marks.seen']([id, 'x'], from(2))).toThrow();
    await expect(handlers['marks.lastSeen']([id], from(2))).rejects.toThrow();
    await expect(handlers['marks.head']([id], from(2))).rejects.toThrow();
  });

  it('decodes the last commit as the tab reads its file, and passes a reason on', async () => {
    const committed = setup({ kind: 'bytes', bytes: new Uint8Array([0xef, 0xbb, 0xbf, 0x68, 0x69]) });
    const { id } = committed.records.open('/r/a.md', 1);
    expect(await committed.handlers['marks.head']([id], from(1))).toEqual({ kind: 'text', text: 'hi' });
    expect(committed.head).toHaveBeenCalledWith('/r/a.md');
    const latin = setup({ kind: 'bytes', bytes: new Uint8Array([0xe9]) });
    const other = latin.records.open('/r/b.txt', 1);
    latin.records.setEncoding(other.id, 1, 'windows-1252');
    expect(await latin.handlers['marks.head']([other.id], from(1))).toEqual({ kind: 'text', text: 'é' });
    const none = setup();
    const third = none.records.open('/x/c.md', 1);
    expect(await none.handlers['marks.head']([third.id], from(1))).toEqual({ kind: 'none', reason: 'not-repo' });
  });
});

describe('marks.head limits (SR-19)', () => {
  /** Each `git show` runs until the test ends it. */
  function slow() {
    let n = 0;
    const records = new TabRegistry(() => `t${++n}`);
    const runs: { file: string; end: (text: string) => void; fail: () => void }[] = [];
    const head = (file: string) =>
      new Promise<HeadBytes>((resolve, reject) => {
        runs.push({ file, end: (text) => resolve({ kind: 'bytes', bytes: new TextEncoder().encode(text) }), fail: () => reject(new Error('git failed')) });
      });
    const handlers = marksHandlers({ records, store: () => null, head, decode });
    const ask = (id: string, window = 1) => handlers['marks.head']([id], from(window));
    const files = () => runs.map((run) => run.file);
    return { records, runs, files, ask };
  }
  /** Lets everything that can go on without a run ending do so. */
  const settled = () => new Promise((resolve) => setImmediate(resolve));

  it('runs one per tab: a repeat call meanwhile gets its result, a later one runs again', async () => {
    const { records, runs, files, ask } = slow();
    const { id } = records.open('/r/a.md', 1);
    const calls = [ask(id), ask(id), ask(id)];
    await settled();
    expect(files()).toEqual(['/r/a.md']);
    runs[0]!.end('one');
    expect(await Promise.all(calls)).toEqual(Array(3).fill({ kind: 'text', text: 'one' }));
    const later = ask(id);
    await settled();
    expect(files()).toHaveLength(2);
    runs[1]!.end('two');
    expect(await later).toEqual({ kind: 'text', text: 'two' });
  });

  it("gives a tab that moved to another file that file's text, once the first run ends", async () => {
    const { records, runs, files, ask } = slow();
    const { id } = records.open('/r/a.md', 1);
    const first = ask(id);
    records.navigate(id, 1, { path: '/r/b.md', anchor: null });
    const second = [ask(id), ask(id)];
    await settled();
    expect(files()).toEqual(['/r/a.md']);
    runs[0]!.end('a');
    expect(await first).toEqual({ kind: 'text', text: 'a' });
    await settled();
    expect(files()).toEqual(['/r/a.md', '/r/b.md']);
    runs[1]!.end('b');
    expect(await Promise.all(second)).toEqual(Array(2).fill({ kind: 'text', text: 'b' }));
  });

  it('runs four in a window at once; the others wait their turn, and another window has its own four', async () => {
    const { records, runs, files, ask } = slow();
    const tabs = Array.from({ length: 6 }, (_, i) => records.open(`/r/${i}.md`, 1).id);
    const calls = tabs.map((id) => ask(id));
    await settled();
    expect(files()).toEqual(['/r/0.md', '/r/1.md', '/r/2.md', '/r/3.md']);
    const elsewhere = ask(records.open('/r/other.md', 2).id, 2);
    await settled();
    expect(files().at(-1)).toBe('/r/other.md');
    runs[2]!.end('2');
    await settled();
    expect(files().slice(5)).toEqual(['/r/4.md']);
    runs[0]!.end('0');
    await settled();
    expect(files().slice(5)).toEqual(['/r/4.md', '/r/5.md']);
    for (const run of runs) run.end('rest');
    await Promise.all([...calls, elsewhere]);
  });

  it('frees its place when a run fails', async () => {
    const { records, runs, files, ask } = slow();
    const tabs = Array.from({ length: 5 }, (_, i) => records.open(`/r/${i}.md`, 1).id);
    const calls = tabs.map((id) => ask(id));
    await settled();
    expect(files()).toHaveLength(4);
    runs[0]!.fail();
    await expect(calls[0]).rejects.toThrow('git failed');
    await settled();
    expect(files()).toHaveLength(5);
    // The tab itself can ask again.
    runs[1]!.end('1');
    const again = ask(tabs[0]!);
    await settled();
    expect(files().at(-1)).toBe('/r/0.md');
    for (const run of runs) run.end('rest');
    expect(await again).toEqual({ kind: 'text', text: 'rest' });
    await Promise.all(calls.slice(1));
  });
});
