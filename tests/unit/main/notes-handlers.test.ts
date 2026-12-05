import { describe, expect, it, vi } from 'vitest';
import { TabRegistry } from '../../../src/core/tabs/registry';
import type { WindowIpcEvent } from '../../../src/main/ipc/register';
import { notesHandlers } from '../../../src/main/notes/handlers';
import type { Note } from '../../../src/shared/notes';

const from = (id: number) => ({ sender: { id } }) as WindowIpcEvent;
const note: Note = { id: 'n1', line: 2, end: 2, quote: 'Step 2', text: 'wrong', at: 1 };

function setup() {
  let n = 0;
  const records = new TabRegistry(() => `t${++n}`);
  const kept = new Map<string, Note[]>();
  const store = { write: vi.fn(async (file: string, notes: Note[]) => void kept.set(file, notes)), read: vi.fn(async (file: string) => kept.get(file) ?? []) };
  const handlers = notesHandlers({ records, store: (window) => (window === 1 ? store : null) });
  return { records, store, handlers };
}

describe('notesHandlers', () => {
  it("keeps and lists a tab's notes under the file main holds for it", async () => {
    const { records, store, handlers } = setup();
    const { id } = records.open('/d/plan.md', 1);
    await handlers['notes.save']([id, [note]], from(1));
    expect(store.write).toHaveBeenCalledWith('/d/plan.md', [note]);
    expect(await handlers['notes.list']([id], from(1))).toEqual([note]);
  });

  it("refuses a tab of another window, and answers none once the profile's store is gone", async () => {
    const { records, handlers } = setup();
    const { id } = records.open('/d/plan.md', 1);
    await expect(handlers['notes.save']([id, [note]], from(2))).rejects.toThrow();
    await expect(handlers['notes.list']([id], from(2))).rejects.toThrow();
    const other = records.open('/d/b.md', 3);
    expect(await handlers['notes.list']([other.id], from(3))).toEqual([]);
  });
});
