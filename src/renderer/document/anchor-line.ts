import { ID_PREFIX } from '../../shared/markdown/ids';
import type { OutlineEntry } from '../worker/pipeline/render';

/**
 * The source line an anchor names: its heading's, or that of the first tag with it as `id` or `name`.
 * Null when nothing has it; an empty anchor is the top.
 */
export function anchorLine(text: string, outline: readonly OutlineEntry[], anchor: string): number | null {
  if (anchor === '') return 1;
  const heading = outline.find(({ id }) => id === anchor || id === `${ID_PREFIX}${anchor}`);
  if (heading) return heading.line;
  for (const [index, line] of text.split('\n').entries()) {
    for (const [, , id] of line.matchAll(/<[a-z][^>]*\s(?:id|name)=(["'])(.*?)\1/gi)) if (id === anchor) return index + 1;
  }
  return null;
}
