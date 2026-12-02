/** The side panel's tabs (ADR-023): what a row, a collapsed marker and the title bar show. */

import { fileName } from '../../shared/paths';
import type { TabView } from '../../shared/tabs';
import { indicators, type Indicator, type TabFlags } from './indicators';
import type { TabStatus } from './store';

/** A row's name: the file's own; the folder line below it tells tabs of the same name apart. */
export function rowName(tab: TabView): string {
  return tab.kind === 'settings' ? 'Settings' : fileName(tab.path);
}

/** The marks a collapsed marker has room for, most pressing first: it shows one. */
const MARKER_MARKS = ['crashed the viewer', 'file missing', 'unsaved changes', 'changed on disk', 'following the end'];

/** A collapsed tab: the name's first letter or digit (a gear for Settings), and its most pressing mark. */
export function markerOf(tab: TabView, status: TabStatus | undefined, flags: TabFlags): { letter: string; mark: Indicator | null } {
  const letter = tab.kind === 'settings' ? '⚙' : (/[\p{L}\p{N}]/u.exec(rowName(tab))?.[0]?.toLocaleUpperCase() ?? '•');
  const shown = indicators(status, flags);
  const mark = MARKER_MARKS.map((words) => shown.find((each) => each.words === words)).find(Boolean) ?? null;
  return { letter, mark };
}

/** The title bar's text with tabs on the left: the shown tab's name and folder. */
export function titleText(tabs: readonly TabView[], active: string | null): string {
  const tab = tabs.find((each) => each.id === active);
  if (!tab) return '';
  return tab.folder ? `${rowName(tab)} · ${tab.folder}` : rowName(tab);
}

/** The pointer rests this long on the collapsed panel before it shows in full (passing over it does nothing). */
export const PEEK_SHOW_MS = 250;
/** Out of the shown panel this long, it collapses again (a pointer that slips out and back keeps it). */
export const PEEK_HIDE_MS = 300;

export interface PanelPeek {
  /** The pointer is on the collapsed panel: it shows after a moment, or stays shown. */
  enter(): void;
  /** Shows it now: a drag over it. */
  show(): void;
  /** The pointer left: it collapses after a moment, unless it comes back. */
  leave(): void;
  /** Collapses it now (and drops a pending show). */
  hide(): void;
  dispose(): void;
}

/**
 * When the collapsed side panel shows in full while the pointer is on it (#121): `onChange` hears each
 * change. A show and a hide never wait at the same time; the latest gesture wins.
 */
export function panelPeek(onChange: (shown: boolean) => void, { showAfter = PEEK_SHOW_MS, hideAfter = PEEK_HIDE_MS } = {}): PanelPeek {
  let shown = false;
  let pending: { to: boolean; timer: ReturnType<typeof setTimeout> } | null = null;
  const cancel = () => {
    if (pending) clearTimeout(pending.timer);
    pending = null;
  };
  const set = (next: boolean) => {
    cancel();
    if (next === shown) return;
    shown = next;
    onChange(next);
  };
  const later = (to: boolean, ms: number) => {
    if (pending?.to === to) return;
    cancel();
    if (shown !== to) pending = { to, timer: setTimeout(() => set(to), ms) };
  };
  return {
    enter: () => later(true, showAfter),
    show: () => set(true),
    leave: () => later(false, hideAfter),
    hide: () => set(false),
    dispose: cancel,
  };
}
