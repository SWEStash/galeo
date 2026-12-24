/** An entry of a native context menu that main builds and shows (ADR-004). */
export interface MenuItem {
  id: string;
  label: string;
  enabled?: boolean;
  /** A tick beside it: the one chosen of a set (a group's colour). */
  checked?: boolean;
  /** Its entries, shown beside it; its own `id` is never chosen. */
  submenu?: readonly MenuItem[];
  /** A line under it, before the next entry. */
  lineAfter?: boolean;
}
