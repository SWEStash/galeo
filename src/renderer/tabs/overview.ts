import type { FormatId } from '../../shared/formats';
import type { TabGroup } from '../../shared/tabs';
import { tabLabels } from '../../shared/tab-labels';
import { FORMAT_NAMES } from '../document/formats';
import { flagsOf, indicators, type Indicator } from './indicators';
import type { TabsView } from './store';

/** A card in the tab overview (UX F17): what the tab bar says about a tab, plus its folder and format. */
export interface OverviewCard {
  id: string;
  label: string;
  /** The tab's folder as the reader sees it (`~/…`); empty for the settings tab. */
  folder: string;
  /** A short badge for the format, shown only; `format` is what a screen reader hears. */
  badge: string;
  format: string | null;
  indicators: Indicator[];
  pinned: boolean;
  active: boolean;
  /** "3 of 9", in the card's accessible name. */
  position: string;
}

const BADGES: Readonly<Record<FormatId, string>> = {
  markdown: 'MD',
  mdx: 'MDX',
  text: 'TXT',
  log: 'LOG',
  json: 'JSON',
  jsonl: 'JSONL',
  yaml: 'YAML',
  toml: 'TOML',
  csv: 'CSV',
  tsv: 'TSV',
  diff: 'DIFF',
  code: 'CODE',
  plain: 'TXT',
};

/** The window's tabs as overview cards, in tab order. */
export function overviewCards(view: Pick<TabsView, 'tabs' | 'active' | 'statuses' | 'reloaded' | 'crashed' | 'updated'>): OverviewCard[] {
  const labels = tabLabels(view.tabs.map((tab) => tab.path));
  return view.tabs.map((tab, index) => {
    const settings = tab.kind === 'settings';
    const format = tab.format ?? 'plain';
    return {
      id: tab.id,
      label: settings ? 'Settings' : labels[index]!,
      folder: tab.folder ?? '',
      badge: settings ? '⚙' : BADGES[format],
      format: settings ? null : FORMAT_NAMES[format],
      indicators: indicators(view.statuses.get(tab.id), flagsOf(view, tab.id)),
      pinned: tab.pinned === true,
      active: tab.id === view.active,
      position: `${index + 1} of ${view.tabs.length}`,
    };
  });
}

/**
 * Where a card dropped before or after another lands in the new order, as `store.move` takes it;
 * null when the drop leaves it where it was.
 */
export function droppedAt(ids: readonly string[], id: string, target: string, where: 'before' | 'after'): number | null {
  const from = ids.indexOf(id);
  const at = ids.indexOf(target);
  if (from < 0 || at < 0) return null;
  const insertion = where === 'before' ? at : at + 1;
  const to = insertion > from ? insertion - 1 : insertion;
  return to === from ? null : to;
}

/** The overview's cards in tab order (ADR-043): each group's cards together under its heading, the rest loose. */
type OverviewPart = { kind: 'card'; card: OverviewCard } | { kind: 'group'; group: TabGroup; cards: OverviewCard[] };

export function overviewParts(view: Pick<TabsView, 'tabs' | 'groups'>, cards: readonly OverviewCard[]): OverviewPart[] {
  const byId = new Map(view.groups.map((group) => [group.id, group]));
  const parts: OverviewPart[] = [];
  view.tabs.forEach((tab, index) => {
    const group = tab.group === undefined ? undefined : byId.get(tab.group);
    const last = parts.at(-1);
    if (!group) parts.push({ kind: 'card', card: cards[index]! });
    else if (last?.kind === 'group' && last.group.id === group.id) last.cards.push(cards[index]!);
    else parts.push({ kind: 'group', group, cards: [cards[index]!] });
  });
  return parts;
}
