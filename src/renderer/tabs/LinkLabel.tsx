import { shortenTarget } from '../../shared/shorten';
import { useLinkTarget } from './link-target';

/**
 * Where the link under the pointer or the keyboard leads (#174): over the path in the status bar, or in
 * the document's corner without one. Hidden from screen readers, which read the link itself.
 */
export function LinkLabel({ tab, className }: { tab: string | null; className: string }) {
  const target = useLinkTarget(tab);
  if (target === null) return null;
  return (
    <span className={className} data-testid="link-target" aria-hidden="true">
      {shortenTarget(target)}
    </span>
  );
}
