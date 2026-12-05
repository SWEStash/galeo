import { NOTE_QUOTE_MAX } from '../../shared/notes';
import { blockElements } from '../document/blocks';

/** What *Add note* is about (ADR-041 pt 6): the text it quotes and its source lines. */
export interface NoteTarget {
  quote: string;
  line: number;
  end: number;
}

const linesOf = (element: HTMLElement): [number, number] => {
  const line = Number(element.dataset['srcLine']);
  return [line, Number(element.dataset['srcEnd'] ?? line)];
};

/** A quote within the cap: longer text is cut, and says so with an ellipsis. */
export const capQuote = (text: string) => (text.length > NOTE_QUOTE_MAX ? `${text.slice(0, NOTE_QUOTE_MAX - 1)}…` : text);

/** The innermost rendered block holding source `line`, or null: blocks come parents first. */
export function blockAt(article: ParentNode, line: number): HTMLElement | null {
  return (
    blockElements(article)
      .filter((element) => {
        const [from, to] = linesOf(element);
        return from <= line && line <= to;
      })
      .at(-1) ?? null
  );
}

/** A rendered block as a note's target: its text on one line, and its lines. */
export function blockTarget(element: HTMLElement): NoteTarget | null {
  const quote = capQuote((element.textContent ?? '').replace(/\s+/g, ' ').trim());
  const [line, end] = linesOf(element);
  return quote ? { quote, line, end } : null;
}

/** A selection in the rendered view as a note's target: from its first block's line to its last block's. */
export function rangeTarget(range: Range): NoteTarget | null {
  const blockOf = (node: Node) => (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>('[data-src-line]') ?? null;
  const first = blockOf(range.startContainer);
  const last = blockOf(range.endContainer) ?? first;
  const quote = capQuote(range.toString().trim());
  if (!first || !last || !quote) return null;
  return { quote, line: linesOf(first)[0], end: Math.max(linesOf(first)[0], linesOf(last)[1]) };
}

/**
 * The source text's lines `line`…`end` as a note's target, with no rendered blocks to go by: the caret's
 * line, unless it is blank.
 */
export function linesTarget(text: (line: number) => string, line: number, end = line): NoteTarget | null {
  const quote = capQuote(
    Array.from({ length: end - line + 1 }, (_, i) => text(line + i).trimEnd())
      .join('\n')
      .trim(),
  );
  return quote ? { quote, line, end } : null;
}
