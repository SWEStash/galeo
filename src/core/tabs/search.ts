import type { TabHit, TabSearchResults, TabSnapshot } from '../../shared/tabs';
import { fileName, folderOf, shownPath } from '../../shared/paths';
import { matchPath } from '../quick-open/matcher';

interface Tab {
  id: string;
  path: string;
  /** Its group's name, if it is in one (ADR-043): shown on its row, and found by the query too. */
  group?: string;
}

/**
 * Tab search (UX F16): the window's open tabs and its closed ones, matched by the path as the
 * reader sees it (`~/…`), as quick open matches. An empty query lists them all as given: open tabs
 * in tab order, closed ones newest first. An open tab's group name matches too (ADR-043).
 */
export function searchTabs(query: string, open: readonly Tab[], closed: readonly Tab[], home: string): TabSearchResults {
  const hits = (tabs: readonly Tab[]): TabHit[] =>
    tabs
      .map((tab, order) => ({ tab, order, match: best(matchPath(query, shownPath(tab.path, home)), tab.group === undefined ? null : matchPath(query, tab.group)) }))
      .filter((each) => each.match !== null)
      .sort((a, b) => b.match!.score - a.match!.score || a.order - b.order)
      .map(({ tab }) => ({ id: tab.id, name: fileName(tab.path), detail: shownPath(folderOf(tab.path), home), ...(tab.group === undefined ? {} : { group: tab.group }) }));
  return { query, open: hits(open), closed: hits(closed) };
}

function best<T extends { score: number }>(a: T | null, b: T | null): T | null {
  return a === null || (b !== null && b.score > a.score) ? b : a;
}

/** A window's open tabs as tab search takes them: not the settings tab, each with its group's name (ADR-043). */
export function searchable(snapshot: TabSnapshot): Tab[] {
  const names = new Map((snapshot.groups ?? []).map((group) => [group.id, group.name]));
  return snapshot.tabs
    .filter((tab) => tab.kind !== 'settings')
    .map((tab) => {
      const group = tab.group === undefined ? undefined : names.get(tab.group);
      return group === undefined ? { id: tab.id, path: tab.path } : { id: tab.id, path: tab.path, group };
    });
}
