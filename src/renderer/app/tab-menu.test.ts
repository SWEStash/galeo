import { describe, expect, it, vi } from 'vitest';
import type { TabStore } from '../tabs/store';
import { runTabMenuChoice } from './tab-menu';

function setup() {
  const store = {
    getSnapshot: () => ({ tabs: [{ id: 'a', path: '/d/a.md' }, { id: 'b', path: '/d/b.md', pinned: true }] }),
    close: vi.fn(),
    closeOthers: vi.fn(),
    reopenClosed: vi.fn(),
    pin: vi.fn(),
    activate: vi.fn(),
  } as unknown as TabStore;
  const chooseWindow = vi.fn();
  const newGroup = vi.fn();
  const groupByFolder = vi.fn();
  return { store, chooseWindow, newGroup, groupByFolder, deps: { store, say: vi.fn(), chooseWindow, newGroup, groupByFolder } };
}

describe('runTabMenuChoice', () => {
  it('closes, reopens and pins or unpins the right-clicked tab', () => {
    const { store, deps } = setup();
    runTabMenuChoice('close', 'a', deps);
    runTabMenuChoice('close-others', 'b', deps);
    runTabMenuChoice('reopen', 'a', deps);
    runTabMenuChoice('pin', 'a', deps);
    runTabMenuChoice('pin', 'b', deps);
    expect(store.close).toHaveBeenCalledWith('a');
    expect(store.closeOthers).toHaveBeenCalledWith('b');
    expect(store.reopenClosed).toHaveBeenCalledOnce();
    expect(vi.mocked(store.pin).mock.calls).toEqual([['a', true], ['b', false]]);
  });

  it('shows the tab before asking which window it goes to', () => {
    const { store, chooseWindow, deps } = setup();
    runTabMenuChoice('move-to', 'b', deps);
    expect(store.activate).toHaveBeenCalledWith('b');
    expect(chooseWindow).toHaveBeenCalledOnce();
  });

  it('asks for a new group name beside the tab (ADR-043)', () => {
    const { newGroup, deps } = setup();
    runTabMenuChoice('group-new', 'a', deps);
    expect(newGroup).toHaveBeenCalledWith('a');
  });

  it('groups the tabs by folder', () => {
    const { groupByFolder, store, deps } = setup();
    runTabMenuChoice('group-by-folder', 'a', deps);
    expect(groupByFolder).toHaveBeenCalledOnce();
    expect(store.activate).not.toHaveBeenCalled();
  });

  it('does nothing for a dismissed menu or a tab that has gone', () => {
    const { store, chooseWindow, deps } = setup();
    runTabMenuChoice(null, 'a', deps);
    runTabMenuChoice('close', 'gone', deps);
    expect(store.close).not.toHaveBeenCalled();
    expect(chooseWindow).not.toHaveBeenCalled();
  });
});
