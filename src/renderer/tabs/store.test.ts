import { describe, expect, it, vi } from 'vitest';
import type { Place, TabSnapshot } from '../../shared/tabs';
import { createTabStore } from './store';

const tab = (id: string) => ({ id, path: `/d/${id}.md` });
const snapshot = (revision: number, ids: string[], active: string | null = null): TabSnapshot => ({
  revision,
  active,
  tabs: ids.map(tab),
});

function setup(initial: TabSnapshot) {
  let push: (snapshot: TabSnapshot) => void = () => {};
  let demote: (ids: string[]) => void = () => {};
  let stale: (id: string) => void = () => {};
  let dragging: (on: boolean) => void = () => {};
  let goTo: (request: { id: string; place: Place }) => void = () => {};
  const api = {
    dragStart: vi.fn().mockResolvedValue(true),
    dragEnd: vi.fn().mockResolvedValue(undefined),
    adopt: vi.fn().mockResolvedValue('x'),
    onDragging: vi.fn((listener: (on: boolean) => void) => {
      dragging = listener;
      return () => {};
    }),
    snapshot: vi.fn().mockResolvedValue(initial),
    activated: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    move: vi.fn().mockResolvedValue(undefined),
    reopenClosed: vi.fn().mockResolvedValue(undefined),
    reopenClosedTab: vi.fn().mockResolvedValue(null),
    position: vi.fn().mockResolvedValue(undefined),
    zoom: vi.fn().mockResolvedValue(undefined),
    width: vi.fn().mockResolvedValue(undefined),
    pin: vi.fn().mockResolvedValue(undefined),
    viewState: vi.fn().mockResolvedValue(undefined),
    renderAgain: vi.fn().mockResolvedValue(undefined),
    onChanged: vi.fn((listener: (snapshot: TabSnapshot) => void) => {
      push = listener;
      return () => {};
    }),
    onDemote: vi.fn((listener: (ids: string[]) => void) => {
      demote = listener;
      return () => {};
    }),
    onStale: vi.fn((listener: (id: string) => void) => {
      stale = listener;
      return () => {};
    }),
    onGoTo: vi.fn((listener: (request: { id: string; place: Place }) => void) => {
      goTo = listener;
      return () => {};
    }),
    groupCreate: vi.fn(async () => 'g1'),
    groupRename: vi.fn().mockResolvedValue(undefined),
    groupCollapse: vi.fn().mockResolvedValue(undefined),
    groupMove: vi.fn().mockResolvedValue(undefined),
    groupDragStart: vi.fn().mockResolvedValue(true),
  };
  const store = createTabStore(api);
  return {
    api,
    store,
    push: (next: TabSnapshot) => push(next),
    demote: (ids: string[]) => demote(ids),
    stale: (id: string) => stale(id),
    dragging: (on: boolean) => dragging(on),
    goTo: (request: { id: string; place: Place }) => goTo(request),
  };
}

describe('createTabStore', () => {
  describe('tab groups (ADR-043)', () => {
    const grouped = (revision: number, active: string, collapsed = false): TabSnapshot => ({
      revision,
      active,
      tabs: [tab('a'), { ...tab('b'), group: 'g' }, { ...tab('c'), group: 'g' }, tab('d')],
      groups: [{ id: 'g', name: 'API docs', color: 'Teal', ...(collapsed ? { collapsed: true as const } : {}) }],
    });

    it("mirrors main's groups, and expands a collapsed group here at once when one of its tabs is shown", async () => {
      const { store } = setup(grouped(1, 'a', true));
      await store.start();
      expect(store.getSnapshot().groups).toEqual([{ id: 'g', name: 'API docs', color: 'Teal', collapsed: true }]);
      store.activate('c');
      expect(store.getSnapshot().groups[0]!.collapsed).toBeUndefined();
    });

    it("shows the next visible tab before collapsing the shown tab's group, and refuses when there is none", async () => {
      const { store, api } = setup(grouped(1, 'b'));
      await store.start();
      expect(store.collapseGroup('g', true)).toBe(true);
      expect(store.getSnapshot().active).toBe('d');
      expect(store.getSnapshot().groups[0]!.collapsed).toBe(true);
      expect(api.groupCollapse).toHaveBeenCalledWith('g', true);

      const alone = setup({ revision: 1, active: 'b', tabs: [{ ...tab('b'), group: 'g' }], groups: [{ id: 'g', name: 'G', color: 'Blue' }] });
      await alone.store.start();
      expect(alone.store.collapseGroup('g', true)).toBe(false);
      expect(alone.store.getSnapshot().groups[0]!.collapsed).toBeUndefined();
      expect(alone.api.groupCollapse).not.toHaveBeenCalled();
    });

    it('renames here at once and tells main; a new group is made by main', async () => {
      const { store, api } = setup(grouped(1, 'a'));
      await store.start();
      store.renameGroup('g', ' Specs ');
      expect(store.getSnapshot().groups[0]!.name).toBe('Specs');
      expect(api.groupRename).toHaveBeenCalledWith('g', ' Specs ');
      expect(await store.createGroup(['a'], 'New')).toBe('g1');
    });
  });

  it("keeps where main asked a tab to go until its document takes it, each ask with a new token (#88)", async () => {
    const { store, push, goTo } = setup(snapshot(1, ['a'], 'a'));
    await store.start();
    const heard = vi.fn();
    store.subscribe(heard);
    push(snapshot(2, ['a', 'b'], 'b'));
    goTo({ id: 'b', place: { line: 42, column: 7 } });
    expect(heard).toHaveBeenCalled();
    const first = store.placeOf('b')!;
    expect(first.place).toEqual({ line: 42, column: 7 });
    goTo({ id: 'b', place: { anchor: 'top' } });
    const second = store.placeOf('b')!;
    expect(second.token).not.toBe(first.token);
    // A late answer for the first ask leaves the second.
    store.placeTaken('b', first.token);
    expect(store.placeOf('b')).toEqual(second);
    store.placeTaken('b', second.token);
    expect(store.placeOf('b')).toBeNull();
    // Gone with its tab.
    goTo({ id: 'a', place: { line: 1 } });
    push(snapshot(3, ['b'], 'b'));
    expect(store.placeOf('a')).toBeNull();
  });

  it("starts from main's tabs, activating the one main last heard of", async () => {
    const { store, api } = setup(snapshot(3, ['a', 'b'], 'b'));
    await store.start();
    expect(store.getSnapshot()).toMatchObject({ active: 'b', tabs: [tab('a'), tab('b')] });
    expect(api.activated).not.toHaveBeenCalled();
  });

  it('activates the first tab when main knows of none, and says so', async () => {
    const { store, api } = setup(snapshot(1, ['a', 'b']));
    await store.start();
    expect(store.getSnapshot().active).toBe('a');
    expect(api.activated).toHaveBeenCalledWith('a');
  });

  it('applies newer snapshots only, even when one arrives before the first pull answers', async () => {
    const { store, push, api } = setup(snapshot(2, ['a']));
    api.snapshot.mockImplementationOnce(async () => {
      push(snapshot(4, ['a', 'b'], 'a'));
      return snapshot(2, ['a']);
    });
    await store.start();
    expect(store.getSnapshot().tabs).toEqual([tab('a'), tab('b')]);
    push(snapshot(3, ['x']));
    expect(store.getSnapshot().tabs).toEqual([tab('a'), tab('b')]);
  });

  it('activates a tab at once, then reports it', async () => {
    const { store, api } = setup(snapshot(1, ['a', 'b'], 'a'));
    await store.start();
    const listener = vi.fn();
    store.subscribe(listener);
    store.activate('b');
    expect(store.getSnapshot().active).toBe('b');
    expect(listener).toHaveBeenCalled();
    expect(api.activated).toHaveBeenLastCalledWith('b');
    store.activate('nope');
    expect(store.getSnapshot().active).toBe('b');
  });

  it('shows a tab main showed itself (a launch into this window, the settings tab)', async () => {
    const { store, push } = setup(snapshot(1, ['a'], 'a'));
    await store.start();
    push(snapshot(2, ['a', 'b'], 'b'));
    expect(store.getSnapshot().active).toBe('b');
  });

  it("keeps its own choice while main hasn't heard of it yet", async () => {
    const { store, api, push } = setup(snapshot(1, ['a', 'b'], 'a'));
    await store.start();
    let heard: () => void = () => {};
    api.activated.mockImplementationOnce(() => new Promise<void>((resolve) => (heard = resolve)));
    store.activate('b');
    // A snapshot main sent before it heard of b still says a.
    push(snapshot(2, ['a', 'b', 'c'], 'a'));
    expect(store.getSnapshot().active).toBe('b');
    heard();
    await Promise.resolve();
    push(snapshot(3, ['a', 'b', 'c'], 'c'));
    expect(store.getSnapshot().active).toBe('c');
  });

  it('closing the active tab activates its right neighbour, or the left one at the end', async () => {
    const { store, api, push } = setup(snapshot(1, ['a', 'b', 'c'], 'b'));
    await store.start();
    store.close('b');
    expect(store.getSnapshot().active).toBe('c');
    expect(api.close).toHaveBeenCalledWith('b');
    push(snapshot(2, ['a', 'c'], 'c'));
    store.close('c');
    expect(store.getSnapshot().active).toBe('a');
  });

  it('closing another tab keeps the active one', async () => {
    const { store } = setup(snapshot(1, ['a', 'b'], 'b'));
    await store.start();
    store.close('a');
    expect(store.getSnapshot().active).toBe('b');
  });

  it('follows main when the active tab disappears from a snapshot', async () => {
    const { store, push } = setup(snapshot(1, ['a', 'b', 'c'], 'b'));
    await store.start();
    push(snapshot(2, ['a', 'c'], null));
    expect(store.getSnapshot().active).toBe('c');
    push(snapshot(3, [], null));
    expect(store.getSnapshot().active).toBeNull();
    push(snapshot(4, ['d'], null));
    expect(store.getSnapshot().active).toBe('d');
  });

  it('keeps the same snapshot object until something changes', async () => {
    const { store, push } = setup(snapshot(1, ['a'], 'a'));
    await store.start();
    const first = store.getSnapshot();
    expect(store.getSnapshot()).toBe(first);
    push(snapshot(1, ['x']));
    expect(store.getSnapshot()).toBe(first);
  });

  it("asks main to move or reopen tabs, and waits for main's snapshot to show it", async () => {
    const { store, api } = setup(snapshot(1, ['a', 'b'], 'a'));
    await store.start();
    store.move('a', 1);
    store.reopenClosed();
    expect(api.move).toHaveBeenCalledWith('a', 1);
    expect(api.reopenClosed).toHaveBeenCalled();
    expect(store.getSnapshot().tabs.map((each) => each.id)).toEqual(['a', 'b']);
  });

  it('activates a reopened tab, whether its snapshot comes before or after the answer', async () => {
    const { store, api, push } = setup(snapshot(1, ['a'], 'a'));
    await store.start();
    api.reopenClosed.mockResolvedValueOnce('b');
    store.reopenClosed();
    await vi.waitFor(() => expect(api.reopenClosed).toHaveBeenCalled());
    await Promise.resolve();
    push(snapshot(2, ['b', 'a'], 'a'));
    expect(store.getSnapshot().active).toBe('b');

    api.reopenClosed.mockImplementationOnce(async () => {
      push(snapshot(3, ['b', 'c', 'a'], 'b'));
      return 'c';
    });
    store.reopenClosed();
    await vi.waitFor(() => expect(store.getSnapshot().active).toBe('c'));
    expect(api.activated).toHaveBeenLastCalledWith('c');
  });

  it('reopens a closed tab tab search chose, by its id, and activates it once main has it', async () => {
    const { store, api, push } = setup(snapshot(1, ['a'], 'a'));
    await store.start();
    api.reopenClosedTab.mockResolvedValueOnce('b');
    store.reopenClosedTab('old-b');
    expect(api.reopenClosedTab).toHaveBeenCalledWith('old-b');
    await Promise.resolve();
    await Promise.resolve();
    push(snapshot(2, ['b', 'a'], 'a'));
    await vi.waitFor(() => expect(store.getSnapshot().active).toBe('b'));
    api.reopenClosedTab.mockResolvedValueOnce(null);
    store.reopenClosedTab('gone');
    await vi.waitFor(() => expect(api.reopenClosedTab).toHaveBeenCalledWith('gone'));
    expect(store.getSnapshot().active).toBe('b');
  });

  it('renders a tab once it is shown, and keeps it rendered until main hibernates it', async () => {
    const { store, push, demote } = setup(snapshot(1, ['a', 'b', 'c'], 'a'));
    await store.start();
    expect(store.getSnapshot().rendered).toEqual(new Set(['a']));
    store.activate('b');
    store.activate('c');
    expect(store.getSnapshot().rendered).toEqual(new Set(['a', 'b', 'c']));
    demote(['a', 'c']);
    expect(store.getSnapshot().rendered).toEqual(new Set(['b', 'c']));
    push(snapshot(2, ['c'], 'c'));
    expect(store.getSnapshot().rendered).toEqual(new Set(['c']));
  });

  it('never hibernates a tab with unsaved changes: its editor holds them', async () => {
    const { store, demote } = setup(snapshot(1, ['a', 'b'], 'a'));
    await store.start();
    store.activate('b');
    store.activate('a');
    const status = { state: 'ready' as const, format: 'markdown' as const, view: 'source' as const, encoding: 'utf-8' as const, lines: 1, words: null, follow: false, editing: true, dirty: true };
    store.setStatus('b', status);
    demote(['b']);
    expect(store.getSnapshot().rendered).toEqual(new Set(['a', 'b']));
    store.setStatus('b', { ...status, dirty: false });
    demote(['b']);
    expect(store.getSnapshot().rendered).toEqual(new Set(['a']));
  });

  it('counts the times main said a tab went stale, so it reads again', async () => {
    const { store, stale } = setup(snapshot(1, ['a', 'b'], 'a'));
    await store.start();
    expect(store.getSnapshot().reads.get('a') ?? 0).toBe(0);
    stale('a');
    stale('a');
    stale('nope');
    expect(store.getSnapshot().reads.get('a')).toBe(2);
    expect(store.getSnapshot().reads.has('nope')).toBe(false);
  });

  describe('tabs whose file changed while another was shown', () => {
    it('marks a background tab whose file changed, never the shown one', async () => {
      const { store, stale } = setup(snapshot(1, ['a', 'b'], 'a'));
      await store.start();
      expect(store.getSnapshot().updated.size).toBe(0);
      stale('b');
      stale('a');
      stale('nope');
      expect([...store.getSnapshot().updated]).toEqual(['b']);
    });

    it('clears the mark once the tab is shown', async () => {
      const { store, stale } = setup(snapshot(1, ['a', 'b'], 'a'));
      await store.start();
      stale('b');
      store.activate('b');
      expect(store.getSnapshot().updated.has('b')).toBe(false);
    });

    it("doesn't mark a tab the page reads again itself (another encoding)", async () => {
      const { store } = setup(snapshot(1, ['a', 'b'], 'a'));
      await store.start();
      store.reread('b');
      expect(store.getSnapshot().updated.size).toBe(0);
    });

    it('forgets a tab that left the window', async () => {
      const { store, stale, push } = setup(snapshot(1, ['a', 'b', 'c'], 'a'));
      await store.start();
      stale('b');
      stale('c');
      store.close('b');
      push(snapshot(2, ['a'], 'a'));
      expect(store.getSnapshot().updated.size).toBe(0);
    });
  });

  it("keeps each tab's last position here, and reports it to main", async () => {
    const { store, api } = setup(snapshot(1, ['a'], 'a'));
    await store.start();
    const where = { line: 7, offset: 2, heading: null, fraction: 0.4 };
    expect(store.positionOf('a')).toBeNull();
    store.moved('a', where);
    expect(store.positionOf('a')).toEqual(where);
    expect(api.position).toHaveBeenCalledWith('a', where);
  });

  it("keeps each tab's status for the tab bar and status bar, dropping closed tabs'", async () => {
    const { store, push } = setup(snapshot(1, ['a', 'b'], 'a'));
    await store.start();
    const status = { state: 'ready' as const, format: 'markdown' as const, view: 'rendered' as const, encoding: 'utf-8' as const, lines: 12, words: 40, follow: false, editing: false, dirty: false };
    store.setStatus('a', status);
    expect(store.getSnapshot().statuses.get('a')).toEqual(status);
    const before = store.getSnapshot();
    store.setStatus('a', { ...status });
    expect(store.getSnapshot()).toBe(before);
    push(snapshot(2, ['b'], 'b'));
    expect(store.getSnapshot().statuses.has('a')).toBe(false);
  });

  it('zooms each tab on its own, in steps, at once, and tells main', async () => {
    const { store, api } = setup(snapshot(1, ['a', 'b'], 'a'));
    await store.start();
    store.zoom('a', 'in');
    store.zoom('a', 'in');
    expect(store.getSnapshot().zooms.get('a')).toBe(1.25);
    expect(api.zoom).toHaveBeenLastCalledWith('a', 1.25);
    expect(store.getSnapshot().zooms.get('b') ?? 1).toBe(1);
    store.zoom('a', 'reset');
    expect(store.getSnapshot().zooms.get('a') ?? 1).toBe(1);
  });

  it('widens each tab on its own from the setting, at once, tells main, and keeps nothing at the setting', async () => {
    const { store, api } = setup(snapshot(1, ['a', 'b'], 'a'));
    await store.start();
    store.width('a', 'wider', 72);
    store.width('a', 'wider', 72);
    expect(store.getSnapshot().widths.get('a')).toBe(88);
    expect(api.width).toHaveBeenLastCalledWith('a', 88);
    expect(store.getSnapshot().widths.has('b')).toBe(false);
    store.width('a', 'full', 72);
    expect(store.getSnapshot().widths.get('a')).toBe('full');
    store.width('a', 'reset', 72);
    expect(store.getSnapshot().widths.has('a')).toBe(false);
    expect(api.width).toHaveBeenLastCalledWith('a', null);
  });

  it("takes reader widths from main's snapshots (a restored session)", async () => {
    const { store } = setup({ revision: 1, active: 'a', tabs: [{ id: 'a', path: '/d/a.md', width: 'full' }, tab('b')] });
    await store.start();
    expect(store.getSnapshot().widths.get('a')).toBe('full');
    expect(store.getSnapshot().widths.has('b')).toBe(false);
  });

  it('knows which tabs crashed the window, as main says', async () => {
    const { store, push } = setup({ revision: 1, active: 'a', tabs: [{ ...tab('a'), crashed: true }, tab('b')] });
    await store.start();
    expect([...store.getSnapshot().crashed]).toEqual(['a']);
    push({ revision: 2, active: 'a', tabs: [tab('a'), tab('b')] });
    expect(store.getSnapshot().crashed.size).toBe(0);
  });

  it('asks main to render a crashed tab again, in the source view when the reader picks it', async () => {
    const { api, store } = setup({ revision: 1, active: 'a', tabs: [{ ...tab('a'), crashed: true }, { ...tab('b'), crashed: true }] });
    await store.start();
    store.renderAgain('a');
    expect(api.viewState).not.toHaveBeenCalled();
    expect(api.renderAgain).toHaveBeenCalledWith('a');
    store.renderAgain('b', 'source');
    expect(store.viewStateOf('b')).toEqual({ view: 'source' });
    expect(api.viewState).toHaveBeenCalledWith('b', { view: 'source' });
    expect(api.renderAgain).toHaveBeenLastCalledWith('b');
  });

  it('keeps where the link that opened a tab pointed, until the tab has a place of its own', async () => {
    const { store } = setup({ revision: 1, active: 'a', tabs: [{ id: 'a', path: '/d/a.md' }, { id: 'b', path: '/d/b.md', anchor: 'details' }] });
    await store.start();
    expect([store.anchorOf('a'), store.anchorOf('b')]).toEqual([null, 'details']);
    store.moved('b', { line: 4, offset: 0, heading: null, fraction: 0.3 });
    expect(store.anchorOf('b')).toBeNull();
  });

  it("takes zoom and last positions from main's snapshots (a restored session)", async () => {
    const where = { line: 4, offset: 0, heading: null, fraction: 0.3 };
    const { store } = setup({ revision: 1, active: 'a', tabs: [{ id: 'a', path: '/d/a.md', zoom: 1.5, position: where }] });
    await store.start();
    expect(store.getSnapshot().zooms.get('a')).toBe(1.5);
    expect(store.positionOf('a')).toEqual(where);
    const here = { ...where, line: 9 };
    store.moved('a', here);
    expect(store.positionOf('a')).toEqual(here);
  });

  it('drops a closed tab at once, so a quick second close closes the next tab, not the same one', async () => {
    const { store, api } = setup(snapshot(1, ['a', 'b', 'c'], 'a'));
    await store.start();
    store.close('a');
    store.close(store.getSnapshot().active!);
    expect(api.close.mock.calls).toEqual([['a'], ['b']]);
    expect(store.getSnapshot()).toMatchObject({ active: 'c', tabs: [tab('c')] });
    store.close('a');
    expect(api.close).toHaveBeenCalledTimes(2);
  });

  it("tells main about a close before the next tab's activation, so no snapshot brings the closed tab back", async () => {
    const { store, api } = setup(snapshot(1, ['a', 'b'], 'a'));
    await store.start();
    const calls: string[] = [];
    api.close.mockImplementation(async (id: string) => void calls.push(`close ${id}`));
    api.activated.mockImplementation(async (id: string) => void calls.push(`activated ${id}`));
    store.close('a');
    expect(calls).toEqual(['close a', 'activated b']);
  });

  it('stops hearing main once stopped', async () => {
    const unsubscribed: string[] = [];
    const { store, api } = setup(snapshot(1, ['a'], 'a'));
    api.onChanged.mockReturnValue(() => unsubscribed.push('changed'));
    api.onDemote.mockReturnValue(() => unsubscribed.push('demote'));
    api.onStale.mockReturnValue(() => unsubscribed.push('stale'));
    await store.start();
    store.stop();
    expect(unsubscribed.sort()).toEqual(['changed', 'demote', 'stale']);
  });

  it('marks a tab reloaded from disk for a second, then clears the mark', async () => {
    vi.useFakeTimers();
    try {
      const { store } = setup(snapshot(1, ['a', 'b'], 'a'));
      await store.start();
      store.reloaded('b');
      expect(store.getSnapshot().reloaded.has('b')).toBe(true);
      vi.advanceTimersByTime(999);
      expect(store.getSnapshot().reloaded.has('b')).toBe(true);
      store.reloaded('b');
      vi.advanceTimersByTime(999);
      expect(store.getSnapshot().reloaded.has('b')).toBe(true);
      vi.advanceTimersByTime(1);
      expect(store.getSnapshot().reloaded.has('b')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts each tab in the view state main kept, and reports the reader's changes once", async () => {
    const initial = snapshot(1, ['a', 'b'], 'a');
    initial.tabs[0] = { ...initial.tabs[0]!, view: 'source', follow: true };
    const { store, api, push } = setup(initial);
    await store.start();
    expect(store.viewStateOf('a')).toEqual({ view: 'source', follow: true });
    expect(store.viewStateOf('b')).toEqual({});
    store.setViewState('a', { view: 'source', follow: true });
    expect(api.viewState).not.toHaveBeenCalled();
    store.setViewState('a', { view: 'source' });
    expect(api.viewState).toHaveBeenCalledWith('a', { view: 'source' });
    expect(store.viewStateOf('a')).toEqual({ view: 'source' });
    // A navigation: main's snapshot names the view state of the entry the tab shows now.
    const next = snapshot(2, ['a', 'b'], 'a');
    next.tabs[0] = { ...next.tabs[0]!, view: 'source', follow: true };
    push(next);
    expect(store.viewStateOf('a')).toEqual({ view: 'source', follow: true });
  });

  it("starts a split tab with the divider where main kept it", async () => {
    const initial = snapshot(1, ['a'], 'a');
    initial.tabs[0] = { ...initial.tabs[0]!, view: 'split', ratio: 0.3 };
    const { store } = setup(initial);
    await store.start();
    expect(store.viewStateOf('a')).toEqual({ view: 'split', ratio: 0.3 });
  });

  describe('tabs moving between windows (ADR-019)', () => {
    it('knows while a tab drag is under way in any window, as main says', async () => {
      const { store, dragging } = setup(snapshot(1, ['a'], 'a'));
      await store.start();
      expect(store.getSnapshot().dragging).toBe(false);
      dragging(true);
      expect(store.getSnapshot().dragging).toBe(true);
      dragging(false);
      expect(store.getSnapshot().dragging).toBe(false);
    });

    it('tells main a drag started, and how it ended: outside every window, or not', async () => {
      const { store, api } = setup(snapshot(1, ['a', 'b'], 'a'));
      await store.start();
      expect(store.draggedHere('token-1')).toBeNull();
      store.dragStarted('a', 'token-1');
      expect(api.dragStart).toHaveBeenCalledWith('a', 'token-1');
      // Its own drag, for a drop back in this window (a reorder), even after the drag ended.
      expect(store.draggedHere('token-1')).toBe('a');
      expect(store.draggedHere('token-2')).toBeNull();
      store.dragEnded('a', false);
      expect(api.dragEnd).toHaveBeenCalledWith('a', false);
      store.dragEnded('a', true);
      expect(api.dragEnd).toHaveBeenCalledWith('a', true);
    });

    it('knows which of its tabs is being dragged until the drag ends; a group drag holds no tab (ADR-043)', async () => {
      const { store } = setup(snapshot(1, ['a', 'b'], 'a'));
      await store.start();
      expect(store.held()).toBeNull();
      store.dragStarted('a', 'token-1');
      expect(store.held()).toBe('a');
      store.dragEnded('a', false);
      expect(store.held()).toBeNull();
      store.groupDragStarted('g1', 'token-2');
      expect(store.held()).toBeNull();
    });

    it("takes a tab dropped from another window by the drag's token, and shows the tab main names once it arrives", async () => {
      const { store, api, push } = setup(snapshot(1, ['a', 'b'], 'a'));
      await store.start();
      store.adopt('token-1', 1);
      expect(api.adopt).toHaveBeenCalledWith('token-1', 1);
      await vi.waitFor(() => expect(api.adopt).toHaveBeenCalled());
      await Promise.resolve();
      push(snapshot(2, ['a', 'x', 'b'], 'a'));
      expect(store.getSnapshot().active).toBe('x');
      expect(api.activated).toHaveBeenLastCalledWith('x');
    });

    it('shows the tab at once when it arrived before main answered', async () => {
      const { store, api, push } = setup(snapshot(1, ['a', 'b'], 'a'));
      await store.start();
      let answer: (id: string | null) => void = () => {};
      api.adopt.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
      store.adopt('token-1', 1);
      push(snapshot(2, ['a', 'x', 'b'], 'a'));
      expect(store.getSnapshot().active).toBe('a');
      answer('x');
      await vi.waitFor(() => expect(store.getSnapshot().active).toBe('x'));
      expect(api.activated).toHaveBeenLastCalledWith('x');
    });

    it("doesn't wait for a tab main refused to hand over", async () => {
      const { store, api, push } = setup(snapshot(1, ['a'], 'a'));
      await store.start();
      api.adopt.mockResolvedValueOnce(null);
      store.adopt('token-1', 0);
      await vi.waitFor(() => expect(api.adopt).toHaveBeenCalled());
      await Promise.resolve();
      push(snapshot(2, ['a', 'x'], 'a'));
      expect(store.getSnapshot().active).toBe('a');
    });
  });
});

describe('closeOthers (#39)', () => {
  const status = { state: 'ready' as const, format: 'markdown' as const, view: 'rendered' as const, encoding: 'utf-8' as const, lines: 1, words: null, follow: false, editing: true, dirty: false };
  const start = async () => {
    const page = setup({ revision: 1, active: 'a', tabs: [{ ...tab('p'), pinned: true }, tab('a'), tab('b'), tab('c'), tab('d')] });
    await page.store.start();
    return page;
  };
  const ids = (page: Awaited<ReturnType<typeof start>>) => page.store.getSnapshot().tabs.map((each) => each.id);

  it('closes every other unpinned tab and shows this one; pinned tabs stay', async () => {
    const page = await start();
    await page.store.closeOthers('c');
    expect(ids(page)).toEqual(['p', 'c']);
    expect(page.store.getSnapshot().active).toBe('c');
    expect(page.api.close.mock.calls.map(([id]) => id).sort()).toEqual(['a', 'b', 'd']);
  });

  it('shows each tab with unsaved changes and asks; a Cancel keeps it and the ones after it', async () => {
    const page = await start();
    for (const id of ['b', 'd']) page.store.setStatus(id, { ...status, dirty: true });
    const asked: { id: string; shown: string | null }[] = [];
    const answers = [true, false];
    page.store.setCloseGuard(async (id) => (asked.push({ id, shown: page.store.getSnapshot().active }), answers.shift()!));
    page.store.setStatus('c', status);
    await page.store.closeOthers('c');
    expect(asked).toEqual([{ id: 'b', shown: 'b' }, { id: 'd', shown: 'd' }]);
    expect(ids(page)).toEqual(['p', 'c', 'd']);
    expect(page.store.getSnapshot().active).toBe('c');
  });

  it('asks nothing without a guard, and does nothing for a tab that is gone', async () => {
    const page = await start();
    page.store.setStatus('b', { ...status, dirty: true });
    await page.store.closeOthers('gone');
    expect(ids(page)).toEqual(['p', 'a', 'b', 'c', 'd']);
    await page.store.closeOthers('a');
    expect(ids(page)).toEqual(['p', 'a']);
  });
});
