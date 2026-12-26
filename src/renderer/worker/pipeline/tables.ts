import type { Element, ElementContent, Root } from 'hast';
import { eachElement, textOf } from '../../../shared/markdown/hast';
import { hasScheme } from '../../../shared/markdown/urls';

/** Up to this many characters a token stays whole; document.css has the widths. */
const TOKEN_MAX = 32;
/** A line of words longer than this wants a column with a least width; a label that wraps once or twice doesn't. */
const LABEL_MAX = 64;

/** Whether a link's text is itself a URL, a path or a file name, rather than words. */
const isAddress = (text: string) => !/\s/.test(text) && (hasScheme(text) || /^www\.|[\\/]|\.[a-z\d]{1,8}(?:#.*)?$/i.test(text));

/** Elements that start a line of their own in a cell. */
const LINES = new Set(['br', 'p', 'li', 'ul', 'ol', 'div', 'details', 'summary', 'blockquote', 'dl', 'dt', 'dd']);

/** Marks a cell's tokens, and says whether one of its lines of words is long. */
function markCell(cell: Element): boolean {
  let line = 0;
  let longest = 0;
  const walk = (nodes: ElementContent[]) => {
    for (const node of nodes) {
      if (node.type === 'text') line += node.value.replace(/\s+/g, ' ').length;
      // A nested table's cells are marked on their own.
      if (node.type !== 'element' || node.tagName === 'table' || node.tagName === 'pre') continue;
      const text = node.tagName === 'code' || (node.tagName === 'a' && node.children.every((child) => child.type === 'text')) ? textOf(node) : null;
      if (text !== null && (node.tagName === 'code' || isAddress(text))) {
        node.properties['dataGaleoToken'] = [...text].length > TOKEN_MAX ? 'long' : 'short';
        continue;
      }
      if (LINES.has(node.tagName)) line = 0;
      walk(node.children);
      longest = Math.max(longest, line);
      if (LINES.has(node.tagName)) line = 0;
    }
    longest = Math.max(longest, line);
  };
  walk(cell.children);
  return longest > LABEL_MAX;
}

/**
 * Marks what a crowded table must keep readable (#195): inline code and links that show an address, as
 * short (kept whole) or long (wrapped at a limit), and the cells of long text, whose column keeps a least width.
 */
export const markTables = () => (tree: Root) => {
  eachElement(tree, (node) => {
    if ((node.tagName === 'td' || node.tagName === 'th') && markCell(node)) node.properties['dataGaleoText'] = '';
  });
};
