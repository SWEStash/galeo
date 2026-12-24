/** A link's target as the status bar shows it: at most about this many characters. */
const TARGET_MAX = 80;

/**
 * A link's target cut in the middle when it is long, so where it starts and the file it ends in stay in
 * view. A web address is never cut before its host ends, even past `max`: a cut there could hide whose it is.
 */
export function shortenTarget(target: string, max = TARGET_MAX): string {
  const chars = [...target];
  if (chars.length <= max) return target;
  const origin = [...(/^[a-z][a-z\d+.-]*:\/\/[^/?#]*/i.exec(target)?.[0] ?? '')].length;
  const head = Math.max(Math.floor((max - 1) / 2), origin);
  const tail = Math.max(max - 1 - head, 0);
  return `${chars.slice(0, head).join('')}…${tail > 0 ? chars.slice(-tail).join('') : ''}`;
}
