import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { isTextDropItem, Tab, TabList, useDrag, useDrop } from 'react-aria-components';
import type { TabGroup, TabView } from '../../shared/tabs';
import { tabLabels } from '../../shared/tab-labels';
import { editors } from '../edit/editors';
import { Icon } from '../ui/icons';
import { watchDragExit } from './drag-exit';
import { fromGaleo, TAB_TYPE } from './drag-types';
import { dropTarget, groupColor, groupDropPosition, groupKey, placeInGroup, stripItems, type Shown } from './groups';
import { flagsOf, indicators, type TabFlags } from './indicators';
import { markerOf, rowName } from './side-panel';
import type { TabStatus, TabStore, TabsView } from './store';
import { edgeScroll, insertion, spanOf, type Axis } from './strip';

/**
 * How the strip draws its tabs: along the tab bar, as rows of the side panel, or as the collapsed
 * panel's markers (ADR-023).
 */
type TabLayout = 'bar' | 'rows' | 'markers';

/** What the window does with a group label (ADR-043). */
export interface GroupActions {
  /** Its menu was asked for (right-click, Shift+F10). */
  onGroupMenu?: (group: string) => void;
  /** It asked to be renamed (F2, a double-click). */
  onRenameGroup?: (group: string) => void;
  /** ←/→ on a side panel group header: collapse or expand. */
  onCollapseGroup?: (group: string, collapsed: boolean) => void;
}

/** A marker the keyboard or the pointer is on: the side panel shows its tooltip beside it. */
export interface MarkerTip {
  text: string;
  /** The marker's middle, from the viewport's top. */
  top: number;
}


/**
 * The group a drop at the caret would join, lit while one of this window's own tabs is dragged over the
 * strip (ADR-043). Out here, not in the strip's state: React Aria draws the tabs from a hidden copy of it.
 */
const litGroup = (() => {
  let group: string | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => group,
    set: (next: string | null) => {
      if (next === group) return;
      group = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
})();

/**
 * The window's tabs as an ARIA tablist, and the drop target around them: tabs dragged here move to
 * the caret, from this window or another (ADR-022), files open there, and a tab dragged out of every
 * window gets one of its own (UX F15). The tab bar and the side panel both show it.
 */
export function TabStrip({
  view,
  store,
  layout,
  stripRef,
  onFilesDropped,
  onMarkerTip,
  onTabMenu,
  onGroupMenu,
  onRenameGroup,
  onCollapseGroup,
  trailing,
}: {
  view: TabsView;
  store: TabStore;
  layout: TabLayout;
  stripRef: RefObject<HTMLDivElement | null>;
  /** Files from the file manager were dropped at the caret: they go after this tab (null: first). */
  onFilesDropped?: (after: string | null) => void;
  onMarkerTip?: (tip: MarkerTip | null) => void;
  /** A tab's right-click menu (or the context-menu key on it) was asked for. */
  onTabMenu?: (id: string) => void;
  /** A group label's menu was asked for (right-click, Shift+F10), by its group id (ADR-043). */
  onGroupMenu?: (group: string) => void;
  /** A group label asked to be renamed (F2, a double-click). */
  onRenameGroup?: (group: string) => void;
  /** ←/→ on a side panel group header: collapse or expand. */
  onCollapseGroup?: (group: string, collapsed: boolean) => void;
  /** Drawn after the last tab, inside the strip (the bar's +), so the strip still takes drops after it. */
  trailing?: ReactNode;
}) {
  const axis: Axis = layout === 'bar' ? 'x' : 'y';
  const labels = tabLabels(view.tabs.map((tab) => tab.path));
  const [caret, setCaret] = useState<{ index: number; offset: number } | null>(null);
  const dropGroup = useSyncExternalStore(litGroup.subscribe, litGroup.get);
  const setDropGroup = litGroup.set;

  // The caret sits between the items on show, tabs and group labels (ADR-043): `index` is that slot, and
  // `shown` the items, for dropTarget to find the place in the whole order and the group.
  const insertionAt = (at: number) => {
    const list = stripRef.current!;
    const elements = [...list.querySelectorAll<HTMLElement>('[role="tab"][data-tab-id], [role="tab"][data-group-id]')];
    const spans = elements.map((element) => spanOf(element.getBoundingClientRect(), axis));
    const box = list.getBoundingClientRect();
    const found = axis === 'x' ? insertion(at, { start: box.left, scroll: list.scrollLeft }, spans) : insertion(at, { start: box.top, scroll: list.scrollTop }, spans);
    const shown: Shown[] = elements.map((element) => (element.dataset['tabId'] ? { tab: element.dataset['tabId'] } : { group: element.dataset['groupId']! }));
    // Still over the item before the slot: at a group's end, the drop joins that group.
    const before = spans[found.index - 1];
    const overBefore = before !== undefined && (axis === 'x' ? box.left : box.top) + at < before.end;
    return { ...found, shown, overBefore };
  };
  const showDropAt = (at: number) => {
    const found = insertionAt(at);
    setCaret(found);
    // Only one of this window's own tabs, not pinned, joins a group on a drop.
    const tab = view.tabs.find((each) => each.id === store.held());
    setDropGroup(tab && !tab.pinned ? dropTarget(view.tabs, found.shown, found.index, found.overBefore).group : null);
  };

  // A drag held near either end of a strip that scrolls moves it that way, a step a frame, and the caret
  // with it: the wheel gets no events during a drag on Linux (#120). It runs while the pointer stays
  // there, also held still, and stops at the end, when the pointer moves away, and when any drag in
  // the page drops or ends (a drag that goes with no event at all only scrolls to the end).
  const edge = useRef<{ at: number; since: number; frame: number; ended: () => void } | null>(null);
  const stopEdgeScroll = () => {
    const state = edge.current;
    if (!state) return;
    cancelAnimationFrame(state.frame);
    edge.current = null;
    document.removeEventListener('drop', state.ended, true);
    document.removeEventListener('dragend', state.ended, true);
  };
  useEffect(() => stopEdgeScroll, []);
  const edgeStep = () => {
    const state = edge.current;
    const list = stripRef.current;
    if (!state || !list) return stopEdgeScroll();
    const geometry =
      axis === 'x'
        ? { size: list.clientWidth, scroll: list.scrollLeft, max: list.scrollWidth - list.clientWidth }
        : { size: list.clientHeight, scroll: list.scrollTop, max: list.scrollHeight - list.clientHeight };
    const step = edgeScroll(state.at, geometry, performance.now() - state.since);
    if (step === 0) return stopEdgeScroll();
    if (axis === 'x') list.scrollLeft += step;
    else list.scrollTop += step;
    showDropAt(state.at);
    state.frame = requestAnimationFrame(edgeStep);
  };
  const dragAt = (at: number) => {
    if (edge.current) return void (edge.current.at = at);
    const ended = () => stopEdgeScroll();
    edge.current = { at, since: performance.now(), frame: requestAnimationFrame(edgeStep), ended };
    document.addEventListener('drop', ended, true);
    document.addEventListener('dragend', ended, true);
  };

  const { dropProps } = useDrop({
    ref: stripRef,
    // Tabs move; files from the file manager open at the caret (their paths reach main from the preload only).
    getDropOperation: (types) => (types.has(TAB_TYPE) ? 'move' : onFilesDropped && !fromGaleo(types) ? 'copy' : 'cancel'),
    // Where it enters counts too: a drag that comes in at an end and rests there moves no further.
    onDropEnter: (event) => dragAt(axis === 'x' ? event.x : event.y),
    onDropMove: (event) => {
      const at = axis === 'x' ? event.x : event.y;
      showDropAt(at);
      dragAt(at);
    },
    onDropExit: () => {
      stopEdgeScroll();
      setCaret(null);
      setDropGroup(null);
    },
    onDrop: async (event) => {
      stopEdgeScroll();
      setCaret(null);
      setDropGroup(null);
      const at = axis === 'x' ? event.x : event.y;
      const item = event.items.filter(isTextDropItem).find((each) => each.types.has(TAB_TYPE));
      const { index: slot, shown, overBefore } = insertionAt(at);
      const target = dropTarget(view.tabs, shown, slot, overBefore);
      if (!item) {
        onFilesDropped?.(target.position === 0 ? null : view.tabs[target.position - 1]!.id);
        return;
      }
      const token = await item.getText(TAB_TYPE);
      const own = store.draggedHere(token);
      // One of this window's groups: it moves whole (ADR-043).
      if (own !== null && view.groups.some((group) => group.id === own)) return store.moveGroup(own, groupDropPosition(view.tabs, shown, slot, own));
      const from = own === null ? -1 : view.tabs.findIndex((tab) => tab.id === own);
      // Another window's tab or group: main hands it over if that window's drag still has this token (ADR-022).
      if (from < 0) return store.adopt(token, target.position);
      const tab = view.tabs[from]!;
      let to = target.position;
      if (to > from) to -= 1;
      // A pinned tab is never in a group: it moves within the pinned block.
      const group = tab.pinned ? null : target.group;
      if (to !== from || group !== (tab.group ?? null)) store.move(tab.id, to, group);
    },
  });

  // Where the pointer is while one of this window's tabs is dragged: a drag that ends out of the window,
  // over another application or none, gives the tab a window of its own unless a galeo window takes it.
  const exit = useRef<ReturnType<typeof watchDragExit> | null>(null);
  useEffect(() => () => exit.current?.stop(), []);
  const dragStarted = (id: string, token: string) => {
    onMarkerTip?.(null);
    exit.current?.stop();
    exit.current = watchDragExit(document);
    // Main moves the tab's unsaved text: it must have the latest before another window takes it.
    editors.get(id)?.keepNow();
    store.dragStarted(id, token);
  };
  const groupDragStarted = (group: string, token: string) => {
    onMarkerTip?.(null);
    exit.current?.stop();
    exit.current = watchDragExit(document);
    for (const tab of view.tabs) if (tab.group === group) editors.get(tab.id)?.keepNow();
    store.groupDragStarted(group, token);
  };
  const dragEnded = (id: string) => {
    setDropGroup(null);
    stopEdgeScroll();
    const outside = exit.current?.outside() ?? false;
    exit.current?.stop();
    exit.current = null;
    store.dragEnded(id, outside);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const label = (event.target as HTMLElement).closest<HTMLElement>('[data-group-id]');
    if (label) {
      const group = label.dataset['groupId']!;
      if (event.key === 'F2') {
        event.preventDefault();
        onRenameGroup?.(group);
      }
      return;
    }
    const tab = (event.target as HTMLElement).closest<HTMLElement>('[data-tab-id]');
    if (event.key === 'Delete' && tab) {
      event.preventDefault();
      store.close(tab.dataset['tabId']!);
    }
  };

  // ←/→ on a side panel group header collapse and expand it; the list would take them first.
  const onKeyDownCapture = (event: KeyboardEvent) => {
    const label = (event.target as HTMLElement).closest<HTMLElement>('[data-group-id]');
    if (!label || layout !== 'rows' || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    event.stopPropagation();
    onCollapseGroup?.(label.dataset['groupId']!, event.key === 'ArrowLeft');
  };

  return (
    <div className="tab-strip" data-axis={axis} ref={stripRef} {...dropProps} onKeyDown={onKeyDown} onKeyDownCapture={onKeyDownCapture}>
      <TabList aria-label="Open documents" className="tab-list" items={stripItems(view.tabs, view.groups, view.active)}>
        {(item) =>
          item.kind === 'group' ? (
            <GroupLabel
              group={item.group}
              count={item.count}
              layout={layout}
              dropTarget={dropGroup === item.group.id}
              onMenu={onGroupMenu && (() => onGroupMenu(item.group.id))}
              onRename={onRenameGroup && (() => onRenameGroup(item.group.id))}
              onDragStart={groupDragStarted}
              onDragEnd={dragEnded}
            />
          ) : (
            <TabItem
              tab={item.tab}
              label={layout === 'bar' ? (item.tab.kind === 'settings' ? 'Settings' : labels[item.index]!) : rowName(item.tab)}
              inGroup={placeInGroup(view.tabs, view.groups, item.tab.id)}
              dropTarget={dropGroup !== null && item.tab.group === dropGroup}
              layout={layout}
              status={view.statuses.get(item.id)}
              hibernated={!view.rendered.has(item.id)}
              flags={flagsOf(view, item.id)}
              onClose={() => store.close(item.id)}
              onDragStart={dragStarted}
              onDragEnd={dragEnded}
              onMarkerTip={onMarkerTip}
              onMenu={onTabMenu && (() => onTabMenu(item.id))}
            />
          )
        }
      </TabList>
      {trailing}
      {caret && <div className="tab-caret" data-testid="tab-caret" style={axis === 'x' ? { left: caret.offset } : { top: caret.offset }} />}
    </div>
  );
}

function TabItem({
  tab,
  label,
  inGroup,
  dropTarget: lit,
  layout,
  status,
  hibernated,
  flags,
  onClose,
  onDragStart,
  onDragEnd,
  onMarkerTip,
  onMenu,
}: {
  tab: TabView;
  label: string;
  /** Its group and place in it (ADR-043): a colour edge, and "group API docs, 1 of 2" after its name. */
  inGroup: { group: TabGroup; at: number; of: number } | null;
  /** In the group a drop at the caret would join: lit. */
  dropTarget: boolean;
  layout: TabLayout;
  status: TabStatus | undefined;
  hibernated: boolean;
  flags: TabFlags;
  onClose: () => void;
  onDragStart: (id: string, token: string) => void;
  onDragEnd: (id: string) => void;
  onMarkerTip: ((tip: MarkerTip | null) => void) | undefined;
  onMenu: (() => void) | undefined;
}) {
  // Each drag's single-use token: the drag carries it, not the tab id (ADR-022). React Aria asks for
  // the items after it reports the start.
  const token = useRef('');
  const { dragProps, isDragging } = useDrag({
    // The custom type only: no other application takes a tab (ADR-019).
    getItems: () => [{ [TAB_TYPE]: token.current }],
    onDragStart: () => {
      token.current = crypto.randomUUID();
      onDragStart(tab.id, token.current);
    },
    onDragEnd: () => onDragEnd(tab.id),
    // Keyboard users reorder with Ctrl+Shift+PgUp/PgDn; Enter on a tab still shows it.
    hasDragButton: true,
  });
  const onAuxClick = (event: MouseEvent) => {
    if (event.button === 1) onClose();
  };
  const shown = indicators(status, flags);
  const marks = shown.map(({ glyph, words }) => (
    <span key={glyph} className="tab-indicator" data-indicator={words} title={words}>
      <span aria-hidden="true">{glyph}</span>
      <span className="visually-hidden">, {words}</span>
    </span>
  ));
  const folder = tab.kind === 'settings' ? '' : (tab.folder ?? '');
  // A pinned tab shows a pin before its name; a screen reader hears "pinned" after it.
  const pin = tab.pinned && <Icon name="pin" className="tab-pin" />;
  const pinned = tab.pinned && <span className="visually-hidden">, pinned</span>;
  const grouped = inGroup && <span className="visually-hidden">{`, group ${inGroup.group.name}, ${inGroup.at} of ${inGroup.of}`}</span>;

  // A collapsed marker's tooltip: on the pointer, and on keyboard focus (not after a click).
  const tipText = [folder ? `${label} · ${folder}` : label, ...shown.map((each) => each.words)].join(', ');
  const showTip = (element: Element) => {
    const box = element.getBoundingClientRect();
    onMarkerTip?.({ text: tipText, top: box.top + box.height / 2 });
  };
  const markerFocus =
    layout === 'markers'
      ? {
          onFocus: (event: FocusEvent<Element>) => {
            if (event.currentTarget.matches(':focus-visible')) showTip(event.currentTarget);
          },
          onBlur: () => onMarkerTip?.(null),
        }
      : {};

  const close = (
    // Pointer only: a tab can't hold another control, and Delete closes it from the keyboard.
    <span
      className="tab-close"
      aria-hidden="true"
      title="Close (Ctrl+W)"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onClose();
      }}
      onAuxClick={onAuxClick}
    >
      <Icon name="close" />
    </span>
  );

  return (
    <Tab
      id={tab.id}
      className="tab"
      data-tab-id={tab.id}
      data-layout={layout}
      data-dragging={isDragging || undefined}
      data-drop-target={lit || undefined}
      data-hibernated={hibernated || undefined}
      data-missing={status?.state === 'missing' || undefined}
      {...(inGroup ? { 'data-group': inGroup.group.id, style: { '--group-color': groupColor(inGroup.group) } as CSSProperties } : {})}
      {...markerFocus}
      // A middle press over the scrolling strip starts Chromium's autoscroll on Windows, and the
      // middle click that closes the tab never comes.
      onMouseDown={(event: MouseEvent) => {
        if (event.button === 1) event.preventDefault();
      }}
      onContextMenu={
        onMenu &&
        ((event: MouseEvent) => {
          event.preventDefault();
          onMenu();
        })
      }
    >
      {layout === 'markers' ? (
        <MarkerContent tab={tab} label={inGroup ? `${label}, group ${inGroup.group.name}, ${inGroup.at} of ${inGroup.of}` : label} folder={folder} status={status} flags={flags} grab={{ ...dragProps, onAuxClick, onPointerEnter: (event: PointerEvent<Element>) => showTip(event.currentTarget), onPointerLeave: () => onMarkerTip?.(null) }}>
          {marks}
        </MarkerContent>
      ) : layout === 'rows' ? (
        <>
          {/* All of the row but its ✕ starts a drag. */}
          <span className="tab-grab" {...dragProps} onAuxClick={onAuxClick} title={tab.path || undefined}>
            <span className="tab-line">
              {pin}
              <span className="tab-label">{label}</span>
              {pinned}
              {grouped}
              {marks}
            </span>
            {folder && (
              <span className="tab-folder">
                <span className="visually-hidden">, </span>
                <bdi>{folder}</bdi>
              </span>
            )}
          </span>
          {close}
        </>
      ) : (
        <>
          {/* All of the tab but its ✕ starts a drag, edge to edge. */}
          <span className="tab-grab" {...dragProps} onAuxClick={onAuxClick}>
            {pin}
            <span className="tab-label" title={tab.path}>
              {label}
            </span>
            {pinned}
            {grouped}
            {marks}
          </span>
          {/* A pinned tab keeps its room for the name: it closes by keys, the menu or a middle click. */}
          {!tab.pinned && close}
        </>
      )}
    </Tab>
  );
}

/** A collapsed tab: its letter and one mark on show; its whole name, folder and indicators for screen readers. */
function MarkerContent({
  tab,
  label,
  folder,
  status,
  flags,
  grab,
  children,
}: {
  tab: TabView;
  label: string;
  folder: string;
  status: TabStatus | undefined;
  flags: TabFlags;
  grab: object;
  children: ReactNode;
}) {
  const { letter, mark } = markerOf(tab, status, flags);
  return (
    <span className="tab-grab" {...grab}>
      <span className="tab-marker" aria-hidden="true">
        {tab.pinned && <Icon name="pin" className="tab-marker-pin" />}
        {letter}
        {mark && (
          <span className="tab-marker-mark" data-indicator={mark.words}>
            {mark.glyph}
          </span>
        )}
      </span>
      <span className="visually-hidden">
        {label}
        {tab.pinned && ', pinned'}
        {folder && `, ${folder}`}
      </span>
      <span className="tab-marker-marks">{children}</span>
    </span>
  );
}

/**
 * A tab group's label (ADR-043): one more stop among the tabs. It is a tab of the list that is never
 * selected: choosing it collapses or expands its group (the window routes its key), and a screen reader
 * hears its name, its tab count and whether it is expanded. React Aria passes no aria-expanded through,
 * so a ref sets it.
 */
function GroupLabel({
  group,
  count,
  layout,
  dropTarget: lit,
  onMenu,
  onRename,
  onDragStart,
  onDragEnd,
}: {
  group: TabGroup;
  count: number;
  layout: TabLayout;
  /** The group a drop at the caret would join: lit. */
  dropTarget: boolean;
  onMenu: (() => void) | undefined;
  onRename: (() => void) | undefined;
  onDragStart: (group: string, token: string) => void;
  onDragEnd: (group: string) => void;
}) {
  // Dragging the label moves the whole group, in the window or to another (ADR-043), as a tab drags.
  const token = useRef('');
  const { dragProps, isDragging } = useDrag({
    getItems: () => [{ [TAB_TYPE]: token.current }],
    onDragStart: () => {
      token.current = crypto.randomUUID();
      onDragStart(group.id, token.current);
    },
    onDragEnd: () => onDragEnd(group.id),
    hasDragButton: true,
  });
  const expanded = !group.collapsed;
  const tabs = count === 1 ? '1 tab' : `${count} tabs`;
  return (
    <Tab
      id={groupKey(group.id)}
      ref={(node: HTMLDivElement | null) => node?.setAttribute('aria-expanded', String(expanded))}
      className="tab-group-label"
      data-group-id={group.id}
      data-layout={layout}
      data-collapsed={group.collapsed || undefined}
      data-dragging={isDragging || undefined}
      data-drop-target={lit || undefined}
      style={{ '--group-color': groupColor(group) } as CSSProperties}
      onDoubleClick={onRename}
      onContextMenu={
        onMenu &&
        ((event: MouseEvent) => {
          event.preventDefault();
          onMenu();
        })
      }
    >
      {layout === 'markers' ? (
        <>
          <span className="tab-group-marker" aria-hidden="true" title={`${group.name} · ${tabs}`} {...dragProps} />
          <span className="visually-hidden">{`${group.name}, tab group, ${tabs}`}</span>
        </>
      ) : (
        // The colour is never the only cue: the name shows, and a collapsed group its count too.
        <span className="tab-group-name" {...dragProps}>
          <span className="tab-group-dot" aria-hidden="true" />
          <span className="tab-group-text">{group.name}</span>
          <span className="visually-hidden">{`, tab group, ${tabs}`}</span>
          {(layout === 'rows' || group.collapsed) && (
            <span className="tab-group-count" aria-hidden="true">
              {count}
            </span>
          )}
          {layout === 'rows' && <Icon name="chevron-down" className="tab-group-chevron" />}
        </span>
      )}
    </Tab>
  );
}
