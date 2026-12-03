import { SPLIT_MAX_RATIO, SPLIT_MIN_RATIO, type ViewMode } from '../../shared/formats';
import documentCss from './document.css?inline';
import type { CsvTable } from '../../shared/csv';
import { createCsvTableView, type CsvTableView } from './csv-table-view';
import type { DiffModel } from './diff-model';
import { createDiffView, type DiffView } from './diff-view';
import type { TreeModel } from './json-tree-model';
import { createJsonTreeView, type JsonTreeView } from './json-tree-view';

/**
 * A rendered view that draws only what is in view (the JSON tree, the CSV table, a diff): it answers for
 * the reader's place itself, since there are no blocks to measure (ADR-018). The table also places
 * fractional lines, for split's scroll sync (ADR-014).
 */
export interface PlacedView {
  topLine(): number;
  scrollToLine(line: number): void;
  focus(): void;
  topPosition?(): number;
  scrollToPosition?(line: number): void;
}

/** A placed view that places fractional lines (the table), for split's scroll sync. */
export function placesFractions(view: PlacedView | null | undefined): view is Required<PlacedView> {
  return view?.topPosition !== undefined && view.scrollToPosition !== undefined;
}
import type { SourceLanguage, SourceView } from './source-view';
import { ratioAt, ratioForKey } from './split-divider';
import { textParagraphs } from './text-reader';

export type ColorScheme = 'light' | 'dark';

export interface DocumentHost {
  readonly root: ShadowRoot;
  /** The rendered view's column. */
  readonly article: HTMLElement;
  /** What scrolls the rendered view: the container, or in split its own pane (ADR-014). */
  readonly renderedScroller: HTMLElement;
  /** Replaces the rendered content with worker output (already sanitized, ADR-003). */
  setContent(html: string): void;
  /** Shows plain text in the reading column (the `.txt` reader), as text nodes only. */
  setReaderText(text: string): void;
  /** Shows a JSON tree named `label`; a new version of the same document updates it in place (ADR-018). */
  setTree(model: TreeModel, label: string): void;
  /** The JSON tree shown, or null. */
  readonly tree: JsonTreeView | null;
  /** Shows a CSV/TSV table of `text` named `label`; a new version updates it in place (ADR-018); `header: false` reads row 1 as data (ADR-021). */
  setTable(text: string, table: CsvTable, label: string, options?: { header?: boolean }): void;
  /** The table shown, or null. */
  readonly table: CsvTableView | null;
  /** Shows a diff named `label`; a new version keeps the line at the top (ADR-039). */
  setDiff(model: DiffModel, label: string): void;
  /** The diff shown, or null. */
  readonly diff: DiffView | null;
  /** The tree, table or diff shown, which answers for the place; null for other content. */
  readonly placed: PlacedView | null;
  /** The source view, created on first use and updated in place afterwards (after `loadSourceView`). */
  /** `grownFrom`: `text` is the shown text, up to there, plus what was added (ADR-033), so only that is inserted. */
  showSource(text: string, language: SourceLanguage, wrap: boolean, grownFrom?: number): SourceView;
  readonly source: SourceView | null;
  /** Shows one view, the other mounted but hidden so switching back is instant; or both, in split. */
  showView(view: ViewMode): void;
  /** The source pane's share of a split's width. */
  setSplitRatio(ratio: number): void;
  /** The reader moved the divider (keys, a double-click or a drag) to `ratio`. */
  onSplitRatio(listener: (ratio: number) => void): void;
  /** Picks the code theme matching the app's scheme. */
  setScheme(scheme: ColorScheme): void;
}

// The only way HTML reaches a document (SR-02). The worker's pipeline sanitized it; under
// Trusted Types, anything else inserting HTML into the page is refused.
const policy = (globalThis as { trustedTypes?: TrustedTypePolicyFactory }).trustedTypes?.createPolicy('galeo-document', {
  createHTML: (html: string) => html,
});

/** Inserts already-sanitized HTML (worker output, or a diagram's checked SVG) through that policy. */
export function setTrustedHtml(target: Element | ShadowRoot, html: string): void {
  target.innerHTML = (policy ? policy.createHTML(html) : html) as string;
}

let sharedSheets: CSSStyleSheet[] | undefined;

/**
 * Constructable sheets shared by every document: KaTeX's layout (once a document has math), the
 * document theme, then the user's global and profile CSS (ADR-006), so changing one sheet
 * restyles every tab at once.
 */
function documentSheets(): CSSStyleSheet[] {
  return (sharedSheets ??= ['', documentCss, '', ''].map((css) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    return sheet;
  }));
}

let sourceViews: typeof import('./source-view') | null = null;
let sourceViewsLoading: Promise<void> | undefined;

/** Whether the source view's editor (CodeMirror) has loaded. */
export const sourceViewLoaded = (): boolean => sourceViews !== null;

/** Loads the editor, the first time any document shows its source. */
export function loadSourceView(): Promise<void> {
  return (sourceViewsLoading ??= import('./source-view').then((module) => {
    sourceViews = module;
  }));
}

let mathStyles: Promise<void> | undefined;

/** Loads KaTeX's styles into every document, the first time a document has math. */
export function loadMathStyles(): Promise<void> {
  return (mathStyles ??= import('katex/dist/katex.min.css?inline').then(({ default: css }) => documentSheets()[0]!.replaceSync(css)));
}

/**
 * The user's `custom.css` files, applied inside documents only: app chrome keeps its own styles
 * (SR-17). `replaceSync` ignores `@import`, so custom CSS can't pull in other files.
 */
export function setCustomCss(css: { global: string; profile: string }): void {
  const sheets = documentSheets();
  sheets.at(-2)!.replaceSync(css.global);
  sheets.at(-1)!.replaceSync(css.profile);
}

/**
 * The split's divider (ADR-014, UX F13): a focusable separator moved by the arrow keys or a drag,
 * reset to half by Home or a double-click.
 */
function splitDivider(container: HTMLElement, current: () => number, move: (ratio: number) => void): HTMLElement {
  const divider = document.createElement('div');
  divider.className = 'galeo-split-divider';
  divider.hidden = true;
  divider.tabIndex = 0;
  divider.setAttribute('role', 'separator');
  divider.setAttribute('aria-orientation', 'vertical');
  divider.setAttribute('aria-label', 'Resize source and preview');
  divider.setAttribute('aria-valuemin', String(SPLIT_MIN_RATIO * 100));
  divider.setAttribute('aria-valuemax', String(SPLIT_MAX_RATIO * 100));
  divider.addEventListener('keydown', (event) => {
    const next = ratioForKey(current(), event.key);
    if (next === null || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    move(next);
  });
  divider.addEventListener('dblclick', () => move(0.5));
  divider.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    divider.setPointerCapture(event.pointerId);
    const drag = (moved: PointerEvent) => move(ratioAt(moved.clientX, container.getBoundingClientRect()));
    const end = () => {
      divider.removeEventListener('pointermove', drag);
      divider.removeEventListener('pointerup', end);
      divider.removeEventListener('pointercancel', end);
    };
    divider.addEventListener('pointermove', drag);
    divider.addEventListener('pointerup', end);
    divider.addEventListener('pointercancel', end);
  });
  return divider;
}

const hosts = new WeakMap<HTMLElement, DocumentHost>();

/**
 * Gives `container` a shadow root holding one document. Mounting the same container again
 * returns the existing host, so React StrictMode's double effects never duplicate a document.
 */
export function mountDocumentHost(container: HTMLElement): DocumentHost {
  const existing = hosts.get(container);
  if (existing) return existing;
  const root = container.attachShadow({ mode: 'open' });
  root.adoptedStyleSheets = documentSheets();
  const article = document.createElement('article');
  article.className = 'galeo-document';
  const sourceParent = document.createElement('div');
  sourceParent.className = 'galeo-source';
  sourceParent.hidden = true;
  // Scrolls only in split; otherwise the container scrolls the rendered view.
  const renderedPane = document.createElement('div');
  renderedPane.className = 'galeo-rendered-pane';
  renderedPane.append(article);
  let ratio = 0.5;
  let ratioListener: ((ratio: number) => void) | undefined;
  // A move shows at once, so the next key steps from it even before the page passes it back.
  const divider = splitDivider(container, () => ratio, (next) => {
    showRatio(next);
    ratioListener?.(next);
  });
  function showRatio(next: number) {
    ratio = next;
    container.style.setProperty('--galeo-split-source', `${Math.round(next * 1000) / 10}%`);
    divider.setAttribute('aria-valuenow', String(Math.round(next * 100)));
  }
  // Source first: on the left in split, and first in the focus order.
  root.append(sourceParent, divider, renderedPane);
  let source: SourceView | null = null;
  let sourceText: string | null = null;
  let tree: JsonTreeView | null = null;
  let table: CsvTableView | null = null;
  let diff: DiffView | null = null;
  /** Other content replaces a tree, a table or a diff. */
  const dropTree = () => {
    tree?.dispose();
    tree = null;
    article.classList.remove('galeo-json');
  };
  const dropTable = () => {
    table?.dispose();
    table = null;
    article.classList.remove('galeo-csv');
  };
  const dropDiff = () => {
    diff?.dispose();
    diff = null;
    article.classList.remove('galeo-diff-document');
  };
  /** Readies the column for a view of its own, once. */
  const clearFor = (kind: 'galeo-json' | 'galeo-csv' | 'galeo-diff-document') => {
    article.classList.remove('galeo-text-reader');
    article.classList.add(kind);
    article.replaceChildren();
  };

  const host: DocumentHost = {
    root,
    article,
    get source() {
      return source;
    },
    get tree() {
      return tree;
    },
    get table() {
      return table;
    },
    get diff() {
      return diff;
    },
    get placed() {
      return tree ?? table ?? diff;
    },
    get renderedScroller() {
      return container.dataset['view'] === 'split' ? renderedPane : container;
    },
    setContent(html) {
      dropTree();
      dropTable();
      dropDiff();
      article.classList.remove('galeo-text-reader');
      setTrustedHtml(article, html);
    },
    setReaderText(text) {
      dropTree();
      dropTable();
      dropDiff();
      article.classList.add('galeo-text-reader');
      article.replaceChildren(
        ...textParagraphs(text).map(({ line, text: paragraph }) => {
          const element = document.createElement('p');
          element.dataset['srcLine'] = String(line);
          element.textContent = paragraph;
          return element;
        }),
      );
    },
    setTree(model, label) {
      if (!tree) {
        dropTable();
        dropDiff();
        clearFor('galeo-json');
        tree = createJsonTreeView({ parent: article, scroller: () => host.renderedScroller, label });
      }
      tree.setModel(model);
    },
    setTable(text, next, label, options) {
      if (!table) {
        dropTree();
        dropDiff();
        clearFor('galeo-csv');
        table = createCsvTableView({ parent: article, scroller: () => host.renderedScroller, label });
      }
      table.setTable(text, next, options);
    },
    setDiff(model, label) {
      if (!diff) {
        dropTree();
        dropTable();
        clearFor('galeo-diff-document');
        diff = createDiffView({ parent: article, scroller: () => host.renderedScroller, label });
      }
      diff.setModel(model);
    },
    showSource(text, language, wrap, grownFrom) {
      if (!source) {
        if (!sourceViews) throw new Error('showSource needs loadSourceView first');
        source = sourceViews.createSourceView({ root, parent: sourceParent, text, language, wrap });
      } else {
        if (grownFrom !== undefined && grownFrom === sourceText?.length) source.appendText(text.slice(grownFrom));
        else if (text !== sourceText) source.setText(text);
        source.setWrap(wrap);
      }
      sourceText = text;
      return source;
    },
    showView(view) {
      article.hidden = view === 'source';
      sourceParent.hidden = view === 'rendered';
      divider.hidden = view !== 'split';
      container.dataset['view'] = view;
      if (view === 'split') container.scrollTop = 0;
    },
    setSplitRatio(next) {
      showRatio(next);
    },
    onSplitRatio(listener) {
      ratioListener = listener;
    },
    setScheme(scheme) {
      container.dataset['scheme'] = scheme;
    },
  };
  hosts.set(container, host);
  return host;
}
