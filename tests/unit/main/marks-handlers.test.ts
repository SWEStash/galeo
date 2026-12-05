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
