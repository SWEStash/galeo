import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TabView } from '../../shared/tabs';
import { markerOf, panelPeek, PEEK_HIDE_MS, PEEK_SHOW_MS, rowName, titleText } from './side-panel';
import type { TabStatus } from './store';

const status = (change: Partial<TabStatus>): TabStatus => ({
  state: 'ready',
  format: 'markdown',
  view: 'rendered',
  encoding: 'utf-8',
  lines: null,
  words: null,
  follow: false,
  editing: false,
  dirty: false,
  ...change,
});

const plan: TabView = { id: 'p', path: '/home/me/docs/plan.md', format: 'markdown', folder: '~/docs' };
const settings: TabView = { id: 's', path: '', kind: 'settings' };
const NONE = { reloaded: false, crashed: false, updated: false };

describe('rowName', () => {
  it("is the file's name, as the folder line below tells tabs of the same name apart", () => {
    expect(rowName(plan)).toBe('plan.md');
    expect(rowName({ id: 'r', path: '/srv/acme/README.md' })).toBe('README.md');
    expect(rowName(settings)).toBe('Settings');
  });
});

describe('markerOf', () => {
  it("shows the name's first letter, a gear for Settings", () => {
    expect(markerOf(plan, undefined, NONE)).toEqual({ letter: 'P', mark: null });
    expect(markerOf({ id: 'b', path: '/home/me/.bashrc' }, undefined, NONE).letter).toBe('B');
    expect(markerOf({ id: 'n', path: '/x/42.txt' }, undefined, NONE).letter).toBe('4');
    expect(markerOf(settings, undefined, NONE).letter).toBe('⚙');
  });

  it('shows one mark: a crash or a missing file first, then unsaved changes, then following the end', () => {
    const mark = (tabStatus: TabStatus | undefined, crashed = false) => markerOf(plan, tabStatus, { ...NONE, crashed }).mark?.words ?? null;
    expect(mark(status({ dirty: true, editing: true, follow: true }), true)).toBe('crashed the viewer');
    expect(mark(status({ state: 'missing', dirty: true }))).toBe('file missing');
    expect(mark(status({ dirty: true, editing: true, follow: true }))).toBe('unsaved changes');
    expect(mark(status({ follow: true, editing: true }))).toBe('following the end');
    expect(mark(status({ editing: true }))).toBeNull();
    expect(markerOf(plan, undefined, { ...NONE, reloaded: true }).mark).toBeNull();
  });

  it('shows a file changed on disk after unsaved changes, before following the end', () => {
    const updated = { ...NONE, updated: true };
    expect(markerOf(plan, status({ follow: true }), updated).mark?.words).toBe('changed on disk');
    expect(markerOf(plan, status({ dirty: true }), updated).mark?.words).toBe('unsaved changes');
  });
});

describe('titleText', () => {
  it("is the shown tab's name and folder, Settings for the Settings tab, and nothing in an empty window", () => {
    expect(titleText([plan, settings], 'p')).toBe('plan.md · ~/docs');
    expect(titleText([plan, settings], 's')).toBe('Settings');
    expect(titleText([{ id: 'n', path: '/notes' }], 'n')).toBe('notes');
    expect(titleText([], null)).toBe('');
  });
});

describe('panelPeek', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const peek = () => {
    const changes: boolean[] = [];
    return { changes, peek: panelPeek((shown) => changes.push(shown)) };
  };

  it('shows once the pointer has rested a moment, and moving on it does not restart the wait', () => {
    const { changes, peek: panel } = peek();
    panel.enter();
    vi.advanceTimersByTime(PEEK_SHOW_MS - 50);
    panel.enter();
    vi.advanceTimersByTime(50);
    expect(changes).toEqual([true]);
  });

  it('passing over it does nothing', () => {
    const { changes, peek: panel } = peek();
    panel.enter();
    vi.advanceTimersByTime(PEEK_SHOW_MS / 2);
    panel.leave();
    vi.advanceTimersByTime(PEEK_SHOW_MS + PEEK_HIDE_MS);
    expect(changes).toEqual([]);
  });

  it('collapses a moment after the pointer leaves, unless it comes back first', () => {
    const { changes, peek: panel } = peek();
    panel.show();
    panel.leave();
    vi.advanceTimersByTime(PEEK_HIDE_MS - 1);
    panel.enter();
    vi.advanceTimersByTime(PEEK_HIDE_MS);
    expect(changes).toEqual([true]);
    panel.leave();
    vi.advanceTimersByTime(PEEK_HIDE_MS);
    expect(changes).toEqual([true, false]);
  });

  it('show and hide act at once and drop what was waiting', () => {
    const { changes, peek: panel } = peek();
    panel.enter();
    panel.hide();
    vi.advanceTimersByTime(PEEK_SHOW_MS);
    expect(changes).toEqual([]);
    panel.show();
    panel.show();
    panel.hide();
    expect(changes).toEqual([true, false]);
  });

  it('dispose drops a pending change', () => {
    const { changes, peek: panel } = peek();
    panel.enter();
    panel.dispose();
    vi.advanceTimersByTime(PEEK_SHOW_MS);
    expect(changes).toEqual([]);
  });
});
