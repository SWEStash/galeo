import { useSyncExternalStore } from 'react';

/** The target shown for the link under the pointer or the keyboard, and the tab it is in. */
let shown: { tab: string; target: string } | null = null;
const listeners = new Set<() => void>();

/** Shows where a tab's link leads, or nothing. Kept outside the tab store: a hover redraws only what shows it. */
export function setLinkTarget(tab: string, target: string | null): void {
  if (target === null && shown?.tab !== tab) return;
  shown = target === null ? null : { tab, target };
  for (const listener of listeners) listener();
}

/** The target to show while `tab` is the shown tab, or null. */
export function useLinkTarget(tab: string | null): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => (shown && shown.tab === tab ? shown.target : null),
  );
}
