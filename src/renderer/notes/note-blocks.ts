import { blockElements } from '../document/blocks';
import { describeBlock, NOTED } from '../document/change-blocks';

/**
 * Tints the rendered blocks the notes are on (ADR-041): for each note's lines, the innermost blocks over
 * them (a paragraph in an item, not the whole list). Returns the block of each note, by note id.
 */
export function markNotedBlocks(article: HTMLElement, notes: readonly { id: string; line: number; end: number }[]): Map<string, HTMLElement> {
  clearNotedBlocks(article);
  const found = new Map<string, HTMLElement>();
  if (notes.length === 0) return found;
  const blocks = blockElements(article).map((element) => {
    const line = Number(element.dataset['srcLine']);
    return { element, line, end: Number(element.dataset['srcEnd'] ?? line) };
  });
  for (const note of notes) {
    const touched = blocks.filter((block) => block.line <= note.end && block.end >= note.line);
    // A touched block holding another touched block is its parent: only the inner ones are tinted.
    const inner = touched.filter((block) => !touched.some((other) => other !== block && block.element.contains(other.element)));
    for (const block of inner) block.element.classList.add(NOTED);
    if (inner[0]) found.set(note.id, inner[0].element);
  }
  for (const block of article.querySelectorAll<HTMLElement>(`.${NOTED}`)) describeBlock(block);
  return found;
}

export function clearNotedBlocks(article: HTMLElement): void {
  for (const block of article.querySelectorAll<HTMLElement>(`.${NOTED}`)) {
    block.classList.remove(NOTED);
    describeBlock(block);
  }
}
