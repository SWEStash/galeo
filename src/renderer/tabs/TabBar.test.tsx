import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Tabs } from 'react-aria-components';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TabView } from '../../shared/tabs';
import { CommandsProvider } from '../commands/useCommands';
import { TabBar } from './TabBar';
import type { TabStore, TabsView } from './store';

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = '';
});

const TABS: TabView[] = [
  { id: 'a', path: '/home/me/acme/README.md', format: 'markdown', folder: '~/acme' },
  { id: 'b', path: '/home/me/docs/plan.md', format: 'markdown', folder: '~/docs' },
];

const view: TabsView = {
  revision: 1,
  tabs: TABS,
  active: 'b',
  rendered: new Set(['b']),
  reads: new Map(),
  statuses: new Map(),
  zooms: new Map(),
  widths: new Map(),
  reloaded: new Set(),
  updated: new Set(),
  crashed: new Set(),
  dragging: false,
  groups: [],
};

const store = { close: vi.fn(), move: vi.fn(), adopt: vi.fn(), draggedHere: vi.fn(), dragStarted: vi.fn(), dragEnded: vi.fn() } as unknown as TabStore;

async function bar(left: boolean, shown: TabsView = view, groupActions = {}) {
  const actions = { onQuickOpen: vi.fn(), onOpenFile: vi.fn(), onOverview: vi.fn(), onSearchTabs: vi.fn(), onCommands: vi.fn() };
  const panel = left ? { width: 220, collapsed: false, onCollapsed: vi.fn(), onWidth: vi.fn() } : null;
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <CommandsProvider platform="linux">
        <Tabs orientation={left ? 'vertical' : 'horizontal'} selectedKey="b">
          <TabBar view={shown} store={store} start={<span data-testid="chip" />} panel={panel} groupActions={groupActions} {...actions} />
        </Tabs>
      </CommandsProvider>,
    ),
  );
  return actions;
}

const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
/** The bar's own children by test id (or class), in order. */
const order = () => [...byId(document.querySelector('[data-testid="title-bar"]') ? 'title-bar' : 'tab-bar').children].map((child) => (child as HTMLElement).dataset['testid'] ?? child.className);

describe('TabBar', () => {
  describe('tab groups (ADR-043)', () => {
    const grouped = (collapsed: boolean): TabsView => ({
      ...view,
      active: 'a',
      tabs: [TABS[0]!, { ...TABS[1]!, group: 'g' }, { id: 'c', path: '/home/me/docs/spec.md', format: 'markdown', folder: '~/docs', group: 'g' }],
      groups: [{ id: 'g', name: 'API docs', color: 'Teal', ...(collapsed ? { collapsed: true as const } : {}) }],
    });
    const tabs = () => [...document.querySelectorAll<HTMLElement>('[role="tab"]')];

    it.each([false, true])("puts a label before a group's tabs, a stop among them that says its tab count (side panel: %s)", async (left) => {
      await bar(left, grouped(false));
      const label = tabs()[1]!;
      expect(label.textContent).toBe(left ? 'API docs, tab group, 2 tabs2' : 'API docs, tab group, 2 tabs');
      expect(label.getAttribute('aria-expanded')).toBe('true');
      expect(label.getAttribute('aria-selected')).toBe('false');
      expect(tabs()[2]!.textContent).toContain(', group API docs, 1 of 2');
      expect(tabs()[3]!.dataset['group']).toBe('g');
      expect(tabs()[3]!.style.getPropertyValue('--group-color')).toBe('#0e9384');
    });

    it("hides a collapsed group's tabs, its label saying so", async () => {
      await bar(false, grouped(true));
      expect(tabs().map((tab) => tab.dataset['tabId'] ?? tab.dataset['groupId'])).toEqual(['a', 'g']);
      expect(tabs()[1]!.getAttribute('aria-expanded')).toBe('false');
    });

    it('renames on F2, and collapses and expands with ←/→ on a side panel header', async () => {
      const actions = { onRenameGroup: vi.fn(), onCollapseGroup: vi.fn(), onGroupMenu: vi.fn() };
      await bar(true, grouped(false), actions);
      const label = tabs()[1]!;
      const key = (key: string) => act(async () => void label.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })));
      await key('F2');
      await key('ArrowLeft');
      await key('ArrowRight');
      await act(async () => void label.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })));
      expect(actions.onRenameGroup).toHaveBeenCalledWith('g');
      expect(actions.onCollapseGroup.mock.calls).toEqual([['g', true], ['g', false]]);
      expect(actions.onGroupMenu).toHaveBeenCalledWith('g');
    });
  });

  it.each([
    ['tab-overview-button', 'Tab overview (Ctrl+Shift+E)', 'onOverview'],
    ['tab-search-button', 'Search tabs (Ctrl+Shift+A)', 'onSearchTabs'],
    ['commands-button', 'Commands (Ctrl+Shift+P)', 'onCommands'],
  ] as const)('%s is named "%s" and runs its command', async (id, name, action) => {
    const actions = await bar(false);
    const button = byId(id);
    expect(button.getAttribute('aria-label')).toBe(name);
    expect(button.title).toBe(name);
    expect(button.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    await act(async () => button.click());
    expect(actions[action]).toHaveBeenCalledOnce();
  });

  it('+ is a menu of quick open and the file chooser, each showing its key (#80)', async () => {
    const actions = await bar(false);
    const plus = byId('tab-new');
    expect(plus.getAttribute('aria-label')).toBe('Open a file');
    expect(plus.getAttribute('aria-haspopup')).toBe('true');
    const item = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((each) => each.textContent?.includes(name))!;
    for (const [name, action] of [['Quick open', 'onQuickOpen'], ['Open file', 'onOpenFile']] as const) {
      await act(async () => plus.click());
      await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).not.toBeNull());
      const rows = [...document.querySelectorAll('[role="menuitem"]')].map((each) => [each.querySelector('.menu-label')?.firstChild?.textContent?.trim(), each.querySelector('kbd')?.textContent]);
      expect(rows).toEqual([
        ['Quick open…', 'Ctrl+P'],
        ['Open file…', 'Ctrl+O'],
      ]);
      await act(async () => item(name).click());
      expect(actions[action]).toHaveBeenCalledOnce();
    }
  });

  it('with the tabs on top: + follows the last tab inside the strip, then the grip, then the tools', async () => {
    await bar(false);
    const strip = document.querySelector('.tab-strip')!;
    expect(strip.lastElementChild).toBe(byId('tab-new'));
    expect(order()).toEqual(['chip', 'tab-strip-host', 'window-grip', 'bar-tools']);
    expect([...byId('bar-tools').children].map((button) => (button as HTMLElement).dataset['testid'])).toEqual(['tab-overview-button', 'tab-search-button', 'commands-button']);
  });

  it('shows a pinned tab with a pin and no ✕; a screen reader hears "pinned"', async () => {
    view.tabs = [{ ...TABS[0]!, pinned: true }, TABS[1]!];
    try {
      await bar(false);
      const [pinned, other] = [...document.querySelectorAll<HTMLElement>('[role="tab"]')];
      expect(pinned!.querySelector('.tab-grab > .tab-pin')).not.toBeNull();
      expect(pinned!.textContent).toContain('README.md, pinned');
      expect(pinned!.querySelector('.tab-close')).toBeNull();
      expect(other!.querySelector('.tab-close')).not.toBeNull();
    } finally {
      view.tabs = TABS;
    }
  });

  it('with the tabs on the left: the panel button, the chip and + start the title bar; the tools end it', async () => {
    await bar(true);
    expect(order()).toEqual(['panel-toggle', 'chip', 'tab-new', 'side-panel', 'title-bar-text', 'window-grip', 'bar-tools']);
    expect(document.querySelector('.tab-strip > [data-testid="tab-new"]')).toBeNull();
  });
});
