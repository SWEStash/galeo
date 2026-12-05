import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Note } from '../../shared/notes';
import { useNotes, type KeptNotes } from './useNotes';

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
});

/** Mounts the hook and lets main's answers land; `result.current` is its latest answer. */
async function renderHook(use: () => ReturnType<typeof useNotes>) {
  const result = { current: null as unknown as ReturnType<typeof useNotes> };
  function Probe() {
    result.current = use();
    return null;
  }
  root = createRoot(document.createElement('div'));
  await act(async () => root!.render(<Probe />));
  return { result };
}
const settle = () => act(async () => {});

const note = (id: string, line: number, quote: string): Note => ({ id, line, end: line, quote, text: 'say', at: 1 });

function kept(list: Note[] = []): KeptNotes & { saved: Note[][] } {
  const saved: Note[][] = [];
  return { saved, list: vi.fn(async () => list), save: vi.fn(async (notes: Note[]) => void saved.push(notes)) };
}

describe('useNotes', () => {
  it("shows main's kept notes, placed in the text", async () => {
    const store = kept([note('a', 1, 'Step one')]);
    const { result } = await renderHook(() => useNotes({ text: 'Step one\nStep two', kept: store, say: vi.fn() }));
    await settle();
    expect(result.current.notes).toEqual([{ ...note('a', 1, 'Step one'), gone: false }]);
    expect(store.save).not.toHaveBeenCalled();
  });

  it('keeps a moved note’s new place, and marks a note whose text went', async () => {
    const store = kept([note('a', 1, 'Step one'), note('b', 2, 'Step two')]);
    const { result } = await renderHook(() => useNotes({ text: 'Intro\nStep one', kept: store, say: vi.fn() }));
    await settle();
    expect(store.saved).toHaveLength(1);
    expect(store.saved[0]!.map(({ id, line }) => [id, line])).toEqual([
      ['a', 2],
      ['b', 2],
    ]);
    expect(result.current.notes.map(({ id, gone }) => [id, gone])).toEqual([
      ['a', false],
      ['b', true],
    ]);
  });

  it('adds, edits, removes and clears, keeping each change', async () => {
    const store = kept();
    const { result } = await renderHook(() => useNotes({ text: 'One\nTwo', kept: store, say: vi.fn(), now: () => 5 }));
    await settle();
    expect(store.list).toHaveBeenCalled();
    act(() => void result.current.add({ quote: 'Two', line: 2, end: 2 }, 'wrong'));
    const [added] = result.current.notes;
    expect(added).toMatchObject({ quote: 'Two', line: 2, text: 'wrong', at: 5, gone: false });
    act(() => result.current.edit(added!.id, 'right'));
    expect(result.current.notes[0]!.text).toBe('right');
    act(() => result.current.remove(added!.id));
    expect(result.current.notes).toEqual([]);
    act(() => void result.current.add({ quote: 'One', line: 1, end: 1 }, 'x'));
    act(() => result.current.clear());
    expect(store.saved.map((list) => list.length)).toEqual([1, 1, 0, 1, 0]);
  });

  it('says when main refuses notes over the size cap', async () => {
    const store = kept();
    store.save = vi.fn(async () => {
      throw new Error("Error invoking remote method 'notes.save': Error: notes too large");
    });
    const say = vi.fn();
    const { result } = await renderHook(() => useNotes({ text: 'One', kept: store, say }));
    await settle();
    expect(store.list).toHaveBeenCalled();
    act(() => void result.current.add({ quote: 'One', line: 1, end: 1 }, 'x'));
    await settle();
    expect(say).toHaveBeenCalledWith('Notes not kept: they are over 1 MB for this file');
  });
});
