// The rendered diff view (ADR-039, UX F14): one fixed-height row per source line, drawn only while
// in view, so a patch of 500,000 lines opens and scrolls like a short one. Plain DOM with text only,
// inside the document's shadow root (ADR-006), like the JSON tree. An ARIA table: each row has the
// old and new line numbers, the change (a mark, never colour alone) and the line. The header of the
// file at the top stays in view above its lines.
import { escapeRegExp, type FindResult } from '../../shared/find';
import type { ChangedRanges } from './change-ranges';
import type { DiffModel } from './diff-model';
import { nextIndex } from './find-rendered';
import type { Finder } from './rendered-finder';
import type { FindOptions } from './source-view';

/** Every row is this tall (px), so a row's place is its index times this. */
export const DIFF_ROW_HEIGHT = 22;

/** Rows drawn beyond each edge of the view, so a scroll shows no gap before the next frame. */
const OVERSCAN = 10;

/** How far ←/→ scroll the view sideways (px). */
const SIDE_STEP = 40;

/** Find stops counting here, as the find bar does elsewhere: "10000+". */
const FIND_CAP = 10_000;

// The find highlights' names, shared with the rendered finder: their styles are the document's.
const ALL = 'galeo-find';
const CURRENT = 'galeo-find-current';

/** A match: its 0-based line, and where it starts and ends in the line's source text. */
interface Match {
  line: number;
  start: number;
  end: number;
}

export interface DiffView {
  readonly element: HTMLElement;
  /** Shows a patch; a new version of the one shown keeps the line at the top. */
  setModel(model: DiffModel): void;
  focus(): void;
  /** The 1-based source line of the row at the top of the view, under the file header. */
  topLine(): number;
  /** Puts the row of 1-based `line` at the top of the view, under its file's header. */
  scrollToLine(line: number): void;
  /** Find in the source text, each match shown on its row (ADR-039). */
  readonly finder: Finder;
  /** Marks the rows of changed lines (ADR-030); the marked places, as 1-based lines in order, for F7. */
  markChanges(ranges: ChangedRanges | null): number[];
  /** Draws now (scrolling draws on the next frame). */
  flush(): void;
  dispose(): void;
}

const CHANGE_NAMES: Record<string, string> = { '+': 'added', '−': 'removed' };

// Change marks (ADR-030): the classes the rendered blocks use, and what a screen reader hears.
const CHANGED_BIT = 1;
const REMOVED_BEFORE_BIT = 2;
const REMOVED_AFTER_BIT = 4;
const CHANGE_MARKS = [
  [CHANGED_BIT, 'galeo-changed', 'changed'],
  [REMOVED_BEFORE_BIT, 'galeo-removed-before', 'text removed before this'],
  [REMOVED_AFTER_BIT, 'galeo-removed-after', 'text removed after this'],
] as const;

function cell(className: string, text: string): HTMLElement {
  const element = document.createElement('span');
  element.className = className;
  element.setAttribute('role', 'cell');
  element.textContent = text;
  return element;
}

export function createDiffView({ parent, scroller, label }: { parent: HTMLElement; scroller: () => HTMLElement; label: string }): DiffView {
  const element = document.createElement('div');
  element.className = 'galeo-diff';
  element.setAttribute('role', 'table');
  element.setAttribute('aria-label', label);
  element.tabIndex = 0;
  // The file header at the top: a copy of the file's first row, so it is hidden from screen readers.
  const sticky = document.createElement('div');
  sticky.className = 'galeo-diff-sticky';
  sticky.setAttribute('aria-hidden', 'true');
  sticky.hidden = true;
  const body = document.createElement('div');
  body.className = 'galeo-diff-body';
  body.setAttribute('role', 'rowgroup');
  element.append(sticky, body);
  parent.append(element);
  let model: DiffModel | null = null;
  let drawn = new Map<number, HTMLElement>();
  let frame = 0;
  let matches: Match[] = [];
  let capped = false;
  let current = -1;
  let query: { text: string; caseSensitive: boolean } | null = null;
  // Per line: CHANGED, REMOVED_BEFORE and REMOVED_AFTER bits (ADR-030).
  let changeFlags: Uint8Array | null = null;
  let changes: ChangedRanges | null = null;

  /** Where the rows start in their scroller's content. */
  const bodyTop = () => {
    const pane = scroller();
    return body.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop;
  };
  const firstInView = () => Math.max(0, Math.floor((scroller().scrollTop - bodyTop()) / DIFF_ROW_HEIGHT));
  /** The line whose row is at the top: under the sticky header when one shows. */
  const topIndex = () => {
    const first = firstInView();
    const file = model?.fileAt(first);
    return file && first > file.first ? Math.min(model!.lines - 1, first + 1) : first;
  };

  function build(line: number): HTMLElement {
    const { kind, oldNumber, newNumber, mark, text } = model!.row(line);
    const item = document.createElement('div');
    item.className = `galeo-diff-row galeo-diff-${kind}`;
    item.setAttribute('role', 'row');
    item.setAttribute('aria-rowindex', String(line + 1));
    item.dataset['srcLine'] = String(line + 1);
    const change = cell('galeo-diff-mark', mark);
    if (mark) change.setAttribute('aria-label', CHANGE_NAMES[mark]!);
    item.append(cell('galeo-diff-number', oldNumber), cell('galeo-diff-number', newNumber), change, cell('galeo-diff-text', text));
    const flags = changeFlags?.[line] ?? 0;
    if (flags) {
      const words = [];
      for (const [bit, name, word] of CHANGE_MARKS) {
        if (!(flags & bit)) continue;
        item.classList.add(name);
        words.push(word);
      }
      item.setAttribute('aria-description', words.join(', '));
    }
    return item;
  }

  /** The per-line flags for `ranges` on the patch shown. */
  function flagsFor(ranges: ChangedRanges | null): Uint8Array | null {
    if (!ranges || !model || model.lines === 0) return null;
    const flags = new Uint8Array(model.lines);
    for (const [from, to] of ranges.changed) for (let line = Math.max(1, from); line <= Math.min(to, model.lines); line++) flags[line - 1]! |= CHANGED_BIT;
    for (const line of ranges.removedAt) {
      if (line > model.lines) flags[model.lines - 1]! |= REMOVED_AFTER_BIT;
      else flags[Math.max(1, line) - 1]! |= REMOVED_BEFORE_BIT;
    }
    return flags;
  }

  /** Rows are drawn again, with or without their marks. */
  function redraw() {
    drawn = new Map();
    body.replaceChildren();
    delete sticky.dataset['line'];
    draw();
  }

  function row(line: number): HTMLElement {
    const existing = drawn.get(line);
    if (existing) return existing;
    const item = build(line);
    drawn.set(line, item);
    return item;
  }

  function drawSticky(first: number) {
    const file = model?.fileAt(first);
    if (!model || !file || first <= file.first) {
      sticky.hidden = true;
      return;
    }
    sticky.hidden = false;
    if (sticky.dataset['line'] === String(file.first)) return;
    sticky.dataset['line'] = String(file.first);
    const copy = build(file.first);
    copy.removeAttribute('role');
    copy.removeAttribute('aria-rowindex');
    sticky.replaceChildren(copy);
  }

  function draw() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!model) return;
    const pane = scroller();
    body.style.height = `${model.lines * DIFF_ROW_HEIGHT}px`;
    const top = firstInView();
    const first = Math.max(0, top - OVERSCAN);
    const last = Math.min(model.lines, Math.ceil((pane.scrollTop - bodyTop() + pane.clientHeight) / DIFF_ROW_HEIGHT) + OVERSCAN);
    for (const [line, item] of drawn) {
      if (line >= first && line < last) continue;
      item.remove();
      drawn.delete(line);
    }
    let cursor = body.firstElementChild;
    for (let line = first; line < last; line++) {
      const item = row(line);
      item.style.top = `${line * DIFF_ROW_HEIGHT}px`;
      if (item === cursor) cursor = cursor.nextElementSibling;
      else body.insertBefore(item, cursor);
    }
    drawSticky(top);
    paintMatches();
  }

  /** Highlights the matches on the rows drawn (the rows in view and a few past them). */
  function paintMatches() {
    const highlights = typeof Highlight === 'undefined' || typeof CSS === 'undefined' || !CSS.highlights ? null : CSS.highlights;
    if (!highlights || !model || !query) return;
    const ranges: Range[] = [];
    let currentRange: Range | null = null;
    // The matches are in line order: start at the first on a drawn row.
    let low = 0;
    let high = matches.length;
    const firstDrawn = Math.min(...drawn.keys());
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (matches[middle]!.line < firstDrawn) low = middle + 1;
      else high = middle;
    }
    for (let at = low; at < matches.length; at++) {
      const match = matches[at]!;
      const item = drawn.get(match.line);
      if (!item) break;
      const offset = model.textOffset(match.line);
      const node = item.lastElementChild?.firstChild;
      if (offset === null || !(node instanceof Text) || match.start < offset || match.end - offset > node.length) continue;
      const range = new Range();
      range.setStart(node, match.start - offset);
      range.setEnd(node, match.end - offset);
      ranges.push(range);
      if (at === current) currentRange = range;
    }
    highlights.set(ALL, new Highlight(...ranges));
    if (currentRange) {
      // Above the other matches' highlight, so its colours win where the two overlap.
      const highlight = new Highlight(currentRange);
      highlight.priority = 1;
      highlights.set(CURRENT, highlight);
    } else highlights.delete(CURRENT);
  }

  /** Every match of `text` in the source lines, up to the cap. */
  function search(text: string, caseSensitive: boolean) {
    matches = [];
    capped = false;
    if (!model || text === '') return;
    const pattern = new RegExp(escapeRegExp(text), caseSensitive ? 'gu' : 'giu');
    for (let line = 0; line < model.lines && !capped; line++) {
      const source = model.source(line);
      pattern.lastIndex = 0;
      for (let found = pattern.exec(source); found; found = pattern.exec(source)) {
        if (matches.length === FIND_CAP) {
          capped = true;
          break;
        }
        matches.push({ line, start: found.index, end: found.index + found[0].length });
        if (found[0].length === 0) pattern.lastIndex++;
      }
    }
  }

  /** The current match's row in the middle of the view (UX F9), then the highlights. */
  function showCurrent(): FindResult {
    const match = matches[current];
    if (match && model) {
      const pane = scroller();
      pane.scrollTop = bodyTop() + match.line * DIFF_ROW_HEIGHT - (pane.clientHeight - DIFF_ROW_HEIGHT) / 2;
    }
    draw();
    return { current: current + 1, total: matches.length, capped };
  }

  /** The first match at or after 0-based `line`, else the first. */
  const firstFrom = (line: number) => Math.max(0, matches.findIndex((match) => match.line >= line));

  const schedule = () => {
    frame ||= requestAnimationFrame(draw);
  };

  const scrollToIndex = (index: number) => {
    if (!model) return;
    const line = Math.max(0, Math.min(model.lines - 1, index));
    const file = model.fileAt(line);
    // Under its file's header, which shows once the file's first row has scrolled past.
    const under = file && line > file.first ? 1 : 0;
    scroller().scrollTop = bodyTop() + (line - under) * DIFF_ROW_HEIGHT;
    draw();
  };

  element.addEventListener('keydown', (event) => {
    if (!model || event.ctrlKey || event.altKey || event.metaKey) return;
    const pane = scroller();
    const page = Math.max(1, Math.floor(pane.clientHeight / DIFF_ROW_HEIGHT) - 2);
    switch (event.key) {
      case 'ArrowDown':
        pane.scrollTop += DIFF_ROW_HEIGHT;
        break;
      case 'ArrowUp':
        pane.scrollTop -= DIFF_ROW_HEIGHT;
        break;
      case 'PageDown':
        pane.scrollTop += page * DIFF_ROW_HEIGHT;
        break;
      case 'PageUp':
        pane.scrollTop -= page * DIFF_ROW_HEIGHT;
        break;
      case 'Home':
        pane.scrollTop = 0;
        break;
      case 'End':
        pane.scrollTop = pane.scrollHeight;
        break;
      case 'ArrowRight':
        pane.scrollLeft += SIDE_STEP;
        break;
      case 'ArrowLeft':
        pane.scrollLeft -= SIDE_STEP;
        break;
      default:
        return;
    }
    event.preventDefault();
    draw();
  });

  let listening: HTMLElement | null = null;
  const listen = () => {
    const pane = scroller();
    if (pane === listening) return;
    listening?.removeEventListener('scroll', schedule);
    pane.addEventListener('scroll', schedule, { passive: true });
    listening = pane;
  };

  const view: DiffView = {
    element,
    setModel(next) {
      const keep = model ? topIndex() : null;
      model = next;
      changeFlags = flagsFor(changes);
      drawn = new Map();
      body.replaceChildren();
      delete sticky.dataset['line'];
      element.setAttribute('aria-rowcount', String(next.lines));
      // As wide as the longest line, so the view scrolls sideways rather than wrapping (ADR-039).
      element.style.setProperty('--galeo-diff-chars', String(next.widest));
      listen();
      // A new version: the same search, from the same match on.
      if (query) {
        const line = matches[current]?.line ?? 0;
        search(query.text, query.caseSensitive);
        current = matches.length === 0 ? -1 : firstFrom(line);
      }
      if (keep !== null) scrollToIndex(keep);
      else draw();
    },
    markChanges(ranges) {
      changes = ranges;
      changeFlags = flagsFor(ranges);
      redraw();
      if (!ranges || !changeFlags) return [];
      // Each run of changed lines once, at its first line, and each removal's place.
      const places: number[] = [];
      for (let line = 0; line < changeFlags.length; line++) {
        const flags = changeFlags[line]!;
        const startsRun = flags & CHANGED_BIT && !(line > 0 && changeFlags[line - 1]! & CHANGED_BIT);
        if (startsRun || flags & (REMOVED_BEFORE_BIT | REMOVED_AFTER_BIT)) places.push(line + 1);
      }
      return places;
    },
    finder: {
      find(text, { caseSensitive, line }: FindOptions) {
        query = { text, caseSensitive };
        search(text, caseSensitive);
        current = matches.length === 0 ? -1 : firstFrom(line === undefined ? topIndex() : line - 1);
        return showCurrent();
      },
      step(direction) {
        current = nextIndex(current, matches.length, direction);
        return showCurrent();
      },
      clear() {
        query = null;
        matches = [];
        current = -1;
        if (typeof CSS !== 'undefined' && CSS.highlights) {
          CSS.highlights.delete(ALL);
          CSS.highlights.delete(CURRENT);
        }
      },
    },
    focus() {
      element.focus({ preventScroll: true });
    },
    topLine: () => (model ? topIndex() + 1 : 1),
    scrollToLine: (line) => scrollToIndex(line - 1),
    flush: draw,
    dispose() {
      cancelAnimationFrame(frame);
      listening?.removeEventListener('scroll', schedule);
      element.remove();
    },
  };
  return view;
}
