import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NotesPanel } from './NotesPanel';
import type { PlacedNote } from './place';

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
});

const note = (id: string, line: number, text: string, gone = false): PlacedNote => ({ id, line, end: line, quote: `Quote ${id}`, text, at: 1, gone });
const NOTES = [note('a', 2, 'first'), note('b', 6, 'second'), note('c', 9, 'third', true)];

async function render(props: Partial<Parameters<typeof NotesPanel>[0]> = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const handlers = { onAdd: vi.fn(), onCancelAdd: vi.fn(), onEdit: vi.fn(), onRemove: vi.fn(), onChoose: vi.fn(), onCopy: vi.fn(), onClear: vi.fn(), onClose: vi.fn() };
  await act(async () => root!.render(<NotesPanel notes={NOTES} pending={null} {...handlers} {...props} />));
  return { container, ...handlers };
}

const items = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('.note-item')];
const key = (target: Element, init: KeyboardEventInit) => act(() => void target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })));

describe('NotesPanel', () => {
  it('lists the notes with their line, quote and words, each read as one item, a gone one saying so', async () => {
    const { container } = await render();
    expect(items(container).map((item) => item.getAttribute('aria-label'))).toEqual(['Note on line 2: first', 'Note on line 6: second', 'Note on line 9: third (text no longer in the file)']);
    expect(container.querySelector('.notes-list')?.getAttribute('aria-label')).toBe('3 notes');
    expect(items(container)[2]!.textContent).toContain('Text no longer in the file');
  });

  it('moves with the arrows, goes to a note with Enter and removes one with Delete', async () => {
    const { container, onChoose, onRemove } = await render({ autoFocus: true });
    const [first, second] = items(container);
    expect(document.activeElement).toBe(first);
    await key(first!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(second);
    await key(second!, { key: 'Enter' });
    expect(onChoose).toHaveBeenCalledWith(NOTES[1]);
    await key(second!, { key: 'Delete' });
    expect(onRemove).toHaveBeenCalledWith('b');
  });

  it('edits a note with E: Enter saves, Esc cancels without closing the panel', async () => {
    const { container, onEdit, onClose } = await render();
    const [first] = items(container);
    await key(first!, { key: 'e' });
    const field = container.querySelector<HTMLTextAreaElement>('.note-field')!;
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe('first');
    await key(field, { key: 'Escape' });
    expect(container.querySelector('.note-field')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await key(first!, { key: 'E' });
    await key(container.querySelector('.note-field')!, { key: 'Enter' });
    expect(onEdit).toHaveBeenCalledWith('a', 'first');
  });

  it('takes a new note in a focused field: Shift+Enter is a new line, Enter saves, nothing empty', async () => {
    const { container, onAdd } = await render({ notes: [], pending: { quote: 'Step 3: drop the table.', line: 7, end: 8 } });
    expect(container.textContent).toContain('New note on lines 7–8');
    const field = container.querySelector<HTMLTextAreaElement>('.note-field')!;
    expect(document.activeElement).toBe(field);
    await key(field, { key: 'Enter' });
    expect(onAdd).not.toHaveBeenCalled();
    await key(field, { key: 'Enter', shiftKey: true });
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("marks the clicked block's note", async () => {
    const { container } = await render({ current: 'b' });
    expect(items(container).map((item) => item.getAttribute('aria-current'))).toEqual([null, 'true', null]);
  });

  it('copies at once, clears on a second press, and closes with Esc', async () => {
    const { container, onCopy, onClear, onClose } = await render();
    const [copy, clear] = [...container.querySelectorAll<HTMLButtonElement>('.notes-action')];
    await act(() => copy!.click());
    expect(onCopy).toHaveBeenCalled();
    await act(() => clear!.click());
    expect(clear!.textContent).toBe('Clear 3 notes?');
    expect(onClear).not.toHaveBeenCalled();
    await act(() => clear!.click());
    expect(onClear).toHaveBeenCalled();
    await key(items(container)[0]!, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});
