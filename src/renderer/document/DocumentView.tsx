import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { clearBlockMarks, markBlocks } from './change-blocks';
import type { ChangedRanges } from './change-ranges';
import { useLatest } from './useLatest';
import type { ImageResult } from '../../shared/documents';
import { offerZoom, type ImageExpand } from './images';
import { offerCodeCopy, richTextOf } from './code-copy';
import type { Printable } from './print';
import type { ViewMode } from '../../shared/formats';
import { ID_PREFIX } from '../../shared/markdown/ids';
import type { CsvTable } from '../../shared/csv';
import type { DiffModel } from './diff-model';
import type { TreeModel } from './json-tree-model';
import type { JsonTreeView } from './json-tree-view';
import type { ScrollAnchor } from '../../shared/tabs';
import { markDocumentPaint } from '../perf';
import type { OutlineEntry } from '../worker/pipeline/render';
import { diffOutline } from './diff-model';
import { anchorAt, blockAtOrBefore, currentHeading, firstVisibleLine, keptTopFor, landingMark, landingOffset, scrollTopFor, type PlacedBlock } from './anchor';
import { attachDiagrams, type Diagrams } from './diagrams';
import { watchLinks } from './link-watch';
import { loadSourceView, mountDocumentHost, placesFractions, sourceViewLoaded, type ColorScheme, type DocumentHost } from './host';
import { createRenderedFinder, type Finder } from './rendered-finder';
import { lineAtOffset, offsetOfLine, syncScrolling, type ScrollSync, type SyncBlock, type SyncPane } from './scroll-sync';
import type { SourceLanguage } from './source-view';
import type { VimHooks } from '../edit/vim-keys';
import { SPLIT_MIN_WIDTH } from './view-modes';
import { NO_MATCHES, type FindResult } from '../../shared/find';
import type { DiagramExpand, FindRequest } from './requests';
import { blockElements, measureBlocks, onFrameScroll } from './blocks';
import { contentWeight } from './content-weight';
import { clearNotedBlocks, markNotedBlocks } from '../notes/note-blocks';
import { blockAt, blockTarget, capQuote, linesTarget, rangeTarget, type NoteTarget } from '../notes/note-target';

/** What the rendered view shows: worker HTML (Markdown), reader text (`.txt`), or a JSON tree, a CSV table (of `source`) or a diff named `label`. */
export type RenderedContent = { html: string } | { text: string } | { tree: TreeModel; label: string } | { table: CsvTable; source: string; label: string; header: boolean } | { diff: DiffModel; label: string };

/** How long main's request for the menu may follow a right-click in the spell-checked editor (#52). */
const SPELLING_CLICK_MS = 2000;

export interface DocumentViewProps {
  /** The rendered view's content, or null while it isn't needed or ready. */
  rendered: RenderedContent | null;
  /** `grownFrom`: the text is the one shown before, up to there, plus what was added (ADR-033). */
  source: { text: string; language: SourceLanguage; grownFrom?: number };
  view: ViewMode;
  wrap: boolean;
  /** Logs: keep the source view at the end; `onFollowEnded` fires when the user scrolls up. */
  follow?: boolean;
  onFollowEnded?: () => void;
  scheme: ColorScheme;
  /** Asks main for a local image the document shows; only its answer is ever loaded. */
  onResolveImage?: (src: string) => Promise<ImageResult>;
  /** A link was clicked; main decides what following it does. */
  onLink?: (href: string, options: { background: boolean }) => void;
  /** The link under the pointer, or reached with the keyboard, changed: its href, or null for none. */
  onLinkShown?: ((href: string | null) => void) | undefined;
  /** A right-click, on a link with its href: main shows the document's menu (ADR-004); the page shows none of its own. */
  onContextMenu?: ((link?: string) => void) | undefined;
  /** A code block's Copy button was pressed (#58): its text. */
  onCopyCode?: ((text: string) => Promise<boolean>) | undefined;
  /** Where to be once the content is in (a tab waking up); the view stays hidden until it's there. */
  initialPosition?: ScrollAnchor | null;
  /** Where the reader is, once scrolling settles. */
  onPosition?: ((position: ScrollAnchor) => void) | undefined;
  /** How much the shown content weighs (UTF-16 bytes), for the warm-tab budget (ADR-002). */
  onWeight?: ((bytes: number) => void) | undefined;
  /** Content is about to go in: crash recovery's breadcrumb (ADR-002), cleared by `onWeight`. */
  onRendering?: (() => void) | undefined;
  /** Scales the document (per tab), not the app around it. */
  zoom?: number;
  /** A diagram's Expand button: show it in the viewer (`returnFocus` after it closes). */
  onExpandDiagram?: ((diagram: DiagramExpand) => void) | undefined;
  /** An image's Expand button or a click on it: show it in the viewer. */
  onExpandImage?: ((image: ImageExpand) => void) | undefined;
  /** Edit mode (ADR-013): the source view takes the reader's typing, and focus when it starts. */
  editable?: boolean;
  /** The reader changed the source text (never for new text from the file). */
  onEdit?: (() => void) | undefined;
  /** Edit mode put the caret in the editor, now showing (anything opened after it keeps the focus). */
  onEditorFocused?: (() => void) | undefined;
  /** Vim keys in edit mode (#51), with what they ask of the tab; the Vim code loads only while set. */
  vim?: VimHooks | undefined;
  /** Spell check in edit mode (#52). */
  spellCheck?: boolean;
  /** Find and replace is open: find searches the source, the only text replace can change. */
  replacing?: boolean;
  /** The heading being read (its id), as the reader scrolls; set to follow it. In the source view, the id of an `onSourceOutline` entry. */
  onHeading?: ((id: string | null) => void) | undefined;
  /** The source view's own outline (YAML, TOML), as the text changes; set to have it. */
  onSourceOutline?: ((entries: OutlineEntry[]) => void) | undefined;
  /** Where to put the source view's cursor (invalid JSON's error), once it shows; a new object moves it again. */
  sourceCursor?: { line: number; column: number } | null;
  /** The source pane's share of the width in split (ADR-014). */
  splitRatio?: number;
  /** The reader moved the split's divider. */
  onSplitRatio?: ((ratio: number) => void) | undefined;
  /** The document area became too narrow for a split, or wide enough again. */
  onNarrow?: ((narrow: boolean) => void) | undefined;
  /** A find to run once the view showing can search (a match chosen in find in all tabs); a new token runs it again. */
  pendingFind?: FindRequest | null;
  /** Where `pendingFind` landed. */
  onPendingFind?: ((result: FindResult) => void) | undefined;
  /** A line to go to once the view showing has it (`path:42`, Ctrl+G; #88); a new token goes again. */
  pendingLine?: { line: number; column?: number | undefined; token: number } | null;
  /** Main's list of the document's links to files that don't exist, asked after each render, to mark. */
  onMissingLinks?: (() => Promise<string[]>) | undefined;
  /** Reading: the reader ticked the task box of the item on this source line; main does it (ADR-031). */
  onToggleTask?: ((line: number) => void) | undefined;
  /** What changed since the reader last looked (ADR-030), to mark; null for none. */
  changes?: ChangedRanges | null;
  /** How many marks the view showing has, or that most of the document changed. */
  onChangeMarks?: ((marks: { count: number; mostChanged: boolean }) => void) | undefined;
  /** The notes still in the text (ADR-041): their blocks and lines are tinted. */
  notes?: readonly { id: string; line: number; end: number }[];
  /** The reader clicked a tinted block: its first source line, to show its note. */
  onNotedBlock?: ((line: number) => void) | undefined;
  /** Find in whichever view is showing, scroll to anchors, and focus the document area. */
  ref?: Ref<DocumentHandle>;
}


/** How long a link's target stays marked before the mark fades (#75). */
const LANDED_MS = 1500;
const LANDED_CLASS = 'galeo-landed';
/** The fade that follows, as long as `--galeo-motion-slow` (#79). */
const FADING_MS = 1000;
const FADING_CLASS = 'galeo-landed-fading';

/** Scrolling has settled once it pauses this long; only then is the position reported. */
const POSITION_SETTLE_MS = 300;

const showsRendered = (view: ViewMode | null) => view === 'rendered' || view === 'split';
const showsSource = (view: ViewMode | null) => view === 'source' || view === 'split';

/** The rendered blocks in scroll-content coordinates, headings named by their id. */
function placedBlocks(host: DocumentHost, scroller: HTMLElement): PlacedBlock[] {
  const origin = scroller.getBoundingClientRect().top - scroller.scrollTop;
  return measureBlocks(host.article, origin).map(({ element, line, top, bottom }) => ({
    line,
    top,
    bottom,
    heading: /^H[1-6]$/.test(element.tagName) && element.id ? element.id : null,
  }));
}

/** The rendered blocks with both their source lines, in the rendered scroller's content coordinates. */
function syncBlocks(host: DocumentHost): SyncBlock[] {
  const scroller = host.renderedScroller;
  const origin = scroller.getBoundingClientRect().top - scroller.scrollTop;
  // A block not laid out has no place to sync to.
  return measureBlocks(host.article, origin).flatMap(({ line, end, top, bottom, laidOut }) => (laidOut ? [{ line, end, top, bottom }] : []));
}

export interface DocumentHandle extends Finder {
  focus(): void;
  /** Scrolls the rendered view to an anchor ('' is the top); false if there's no such place. */
  scrollToAnchor(anchor: string): boolean;
  /**
   * Lands a followed link on its anchor ('' is the top): a little below the top of the view, marked
   * for a moment (#75); false if there's no such place.
   */
  landOnAnchor(anchor: string): boolean;
  /** Scrolls the source view to a line; a diff's rows while they show (its outline, ADR-039). */
  scrollToLine(line: number): void;
  /**
   * Goes to 1-based `line` in the view showing (#88): the source puts the caret there (at `column`),
   * centred; a rendered view puts the block holding it at the top; split does both.
   */
  goToLine(line: number, column?: number): void;
  /** The source view's text with the reader's edits, or null before it exists. */
  sourceText(): string | null;
  /**
   * Whether a right-click in the spell-checked editor just went through to Chromium (#52), so the menu
   * main asks for next is this one's; true once per right-click.
   */
  takeSpellingClick(): boolean;
  /** Puts the file's text back in the source view, dropping the reader's edits. */
  replaceSource(text: string): void;
  /** Edit mode: the source's find count after an edit, the caret left where it is; null while find is in the rendered pane. */
  recountFind(): FindResult | null;
  /** Edit mode: replaces the current find match in the source and moves to the next. */
  replace(text: string): FindResult;
  /** Edit mode: replaces every find match in the source; how many it replaced. */
  replaceAll(text: string): number;
  /** The JSON tree shown, or null. */
  tree(): JsonTreeView | null;
  /** The rendered document as rich text (its HTML and plain text), or null when none is rendered. */
  richText(): { html: string; text: string } | null;
  /** What a print copy is made from (#56): the rendered HTML and its images' URLs, or null. */
  printable(): Printable | null;
  /** Goes to the next (1) or previous (-1) change mark, wrapping round; null when there is none. */
  stepChange(direction: 1 | -1): { index: number; count: number } | null;
  /**
   * The text selected in the view the reader is in, and the source line it starts on (#70): the
   * editor's when it has the focus or shows alone, else the rendered view's; null with none.
   */
  selection(): { text: string; line: number | undefined } | null;
  /**
   * What *Add note* would be about (ADR-041 pt 6): the selection, else the block at the caret (source)
   * or the block last clicked (rendered); null with none, or in a view that takes no notes.
   */
  noteTarget(): NoteTarget | null;
}

const NO_NOTES: readonly { id: string; line: number; end: number }[] = [];

/** The source line at the top of the rendered view. */
function renderedTopLine(host: DocumentHost): number {
  // A tree or a table draws only the rows in view: it knows its own place.
  if (host.placed) return host.placed.topLine();
  const viewportTop = host.renderedScroller.getBoundingClientRect().top;
  return firstVisibleLine(measureBlocks(host.article, 0), viewportTop);
}

function scrollRenderedTo(host: DocumentHost, line: number): void {
  if (host.placed) return host.placed.scrollToLine(line);
  const blocks = blockElements(host.article);
  const index = blockAtOrBefore(
    blocks.map((element) => Number(element.dataset['srcLine'])),
    line,
  );
  blocks[index]?.scrollIntoView({ block: 'start' });
}

/**
 * A document, rendered outside React (ADR-006): React owns only the container element; the
 * document lives in its shadow root and is updated in place. Switching views keeps the reading
 * position through the blocks' source lines (UX F10).
 */
export function DocumentView({
  rendered,
  source,
  view,
  wrap,
  follow = false,
  onFollowEnded,
  onLink,
  onLinkShown,
  onContextMenu,
  onCopyCode,
  onResolveImage,
  scheme,
  initialPosition = null,
  onPosition,
  onWeight,
  onRendering,
  zoom = 1,
  onHeading,
  onSourceOutline,
  onExpandDiagram,
  onExpandImage,
  editable = false,
  onEdit,
  onEditorFocused,
  vim,
  spellCheck = false,
  replacing = false,
  sourceCursor = null,
  splitRatio = 0.5,
  onSplitRatio,
  onNarrow,
  pendingFind = null,
  onPendingFind,
  pendingLine = null,
  changes = null,
  onChangeMarks,
  notes = NO_NOTES,
  onNotedBlock,
  onToggleTask,
  onMissingLinks,
  ref,
}: DocumentViewProps) {
  const container = useRef<HTMLDivElement>(null);
  // A waking tab is inserted hidden, scrolled to its place, then shown: no visible jump (ADR-002).
  const [waking, setWaking] = useState(initialPosition !== null);
  const positionListener = useLatest(onPosition);
  const linkListener = useLatest(onLink);
  const menuListener = useLatest(onContextMenu);
  const shownLinkListener = useLatest(onLinkShown);
  const linkWatch = useRef<ReturnType<typeof watchLinks> | null>(null);
  /** When a right-click last went through to Chromium's spell checker (#52). */
  const spellingClick = useRef(-Infinity);
  const shownView = useRef<ViewMode | null>(null);
  const editing = useLatest(editable);
  const renderedFinder = useRef<Finder | null>(null);
  // The split pane the reader last turned to: find searches it, else the source (ADR-014).
  const turnedTo = useRef<'source' | 'rendered'>('source');
  const host = () => mountDocumentHost(container.current!);
  const sync = useRef<{ controller: ScrollSync; rendered: SyncPane } | null>(null);
  /** The link target marked last, and the timer that clears its mark. */
  const landed = useRef<{ target: Element; timer: ReturnType<typeof setTimeout> } | null>(null);
  /** The heading a link landed on, and where the view was left: the current heading until the reader scrolls. */
  const landedHeading = useRef<{ id: string; top: number } | null>(null);
  /** The block the reader last clicked in the rendered view, by its line: what *Add note* is about. */
  const clickedLine = useRef<number | null>(null);

  const inRendered = () => (renderedFinder.current ??= createRenderedFinder(host().article, () => host().renderedScroller));
  /** The finder for the view showing. */
  const active = (): Finder => {
    const sourceView = host().source;
    // A diff's rows are its lines: it finds in them itself (ADR-039).
    const diff = host().diff;
    if (diff && view === 'rendered') return diff.finder;
    // A tree or a table draws only the rows in view: the source holds all its text.
    if ((view === 'source' || (view === 'split' && (replacing || turnedTo.current === 'source' || host().placed))) && sourceView) {
      return { find: sourceView.find, step: sourceView.findStep, clear: sourceView.clearFind };
    }
    return inRendered();
  };

  /** The element an anchor names: footnote links name the full id, heading links the slug, which has the prefix. */
  const anchorTarget = (anchor: string): HTMLElement | null => {
    const root = host().root;
    return root.getElementById(anchor) ?? root.getElementById(`${ID_PREFIX}${anchor}`);
  };
  /** Marks a link's target for a moment; the mark fades as it goes (document.css). */
  const markLanded = (target: Element) => {
    if (landed.current) {
      clearTimeout(landed.current.timer);
      landed.current.target.classList.remove(LANDED_CLASS, FADING_CLASS);
    }
    target.classList.add(LANDED_CLASS);
    const fade = () => {
      target.classList.replace(LANDED_CLASS, FADING_CLASS);
      landed.current = { target, timer: setTimeout(done, FADING_MS) };
    };
    const done = () => {
      target.classList.remove(FADING_CLASS);
      landed.current = null;
    };
    landed.current = { target, timer: setTimeout(fade, LANDED_MS) };
  };

  const goToLine = (line: number, column = 1) => {
    const documentHost = host();
    if (showsSource(view)) documentHost.source?.select(line, column);
    if (showsRendered(view)) scrollRenderedTo(documentHost, line);
  };

  useImperativeHandle(ref, () => {
    const handle: DocumentHandle = {
      takeSpellingClick: () => {
        const recent = performance.now() - spellingClick.current < SPELLING_CLICK_MS;
        spellingClick.current = -Infinity;
        return recent;
      },
      find: (query, options) => active().find(query, options),
      step: (direction) => active().step(direction),
      clear: () => {
        inRendered().clear();
        host().diff?.finder.clear();
        host().source?.clearFind();
      },
      // In edit mode the caret goes back into the editor; otherwise the document takes focus.
      focus: () => {
        const source = host().source;
        const placed = host().placed;
        if (editing.current && source && showsSource(shownView.current)) source.view.focus();
        else if (placed && shownView.current === 'rendered') placed.focus();
        else container.current?.focus();
      },
      sourceText: () => host().source?.text() ?? null,
      selection: () => {
        const source = host().source;
        if (source && (view === 'source' || (view === 'split' && source.view.hasFocus))) {
          const { from, to } = source.view.state.selection.main;
          return from === to ? null : { text: source.view.state.sliceDoc(from, to), line: source.view.state.doc.lineAt(from).number };
        }
        if (view === 'source') return null;
        // Chromium answers for a shadow root's own selection; the document's stops at its host.
        const root = host().root as ShadowRoot & { getSelection?: () => Selection | null };
        const selected = root.getSelection?.() ?? null;
        const range = selected && selected.rangeCount > 0 ? selected.getRangeAt(0) : null;
        if (!range || range.collapsed || !host().article.contains(range.commonAncestorContainer)) return null;
        const start = range.startContainer;
        const block = (start instanceof Element ? start : start.parentElement)?.closest<HTMLElement>('[data-src-line]');
        return { text: range.toString(), line: block ? Number(block.dataset['srcLine']) : undefined };
      },
      noteTarget: () => {
        const source = host().source;
        const article = host().article;
        if (source && (view === 'source' || (view === 'split' && source.view.hasFocus))) {
          const { state } = source.view;
          const { from, to } = state.selection.main;
          const text = (line: number) => state.doc.line(line).text;
          const first = state.doc.lineAt(from).number;
          if (from !== to) {
            const quote = state.sliceDoc(from, to).trim();
            return quote ? { quote: capQuote(quote), line: first, end: state.doc.lineAt(to).number } : null;
          }
          // A Markdown file's rendered blocks say how far the caret's block goes; other text, its line.
          const block = blockAt(article, first);
          if (!block) return linesTarget(text, first);
          const end = Number(block.dataset['srcEnd'] ?? block.dataset['srcLine']);
          return linesTarget(text, Number(block.dataset['srcLine']), Math.min(end, state.doc.lines));
        }
        if (view === 'source' || host().placed || host().diff) return null;
        const root = host().root as ShadowRoot & { getSelection?: () => Selection | null };
        const selected = root.getSelection?.() ?? null;
        const range = selected && selected.rangeCount > 0 ? selected.getRangeAt(0) : null;
        if (range && !range.collapsed && article.contains(range.commonAncestorContainer)) return rangeTarget(range);
        const clicked = clickedLine.current === null ? null : blockAt(article, clickedLine.current);
        return clicked ? blockTarget(clicked) : null;
      },
      replaceSource: (text) => host().source?.setText(text),
      goToLine,
      scrollToLine: (line) => {
        const diff = host().diff;
        if (diff && showsRendered(view)) diff.scrollToLine(line);
        else host().source?.scrollToLine(line);
      },
      recountFind: () => {
        const sourceView = host().source;
        return sourceView && active().find === sourceView.find ? sourceView.findRecount() : null;
      },
      replace: (text) => host().source?.replace(text) ?? NO_MATCHES,
      replaceAll: (text) => host().source?.replaceAll(text) ?? 0,
      tree: () => host().tree,
      richText: () => (host().article.childElementCount > 0 ? richTextOf(host().article) : null),
      printable: () => {
        const shown = renderedNow.current;
        if (!shown || !('html' in shown)) return null;
        const images = new Map<string, string>();
        for (const image of host().article.querySelectorAll<HTMLImageElement>('img[data-galeo-src]')) if (image.src) images.set(image.dataset['galeoSrc']!, image.src);
        return { html: shown.html, images };
      },
      stepChange: (direction) => {
        const marks = changeMarks.current;
        const inSource = view === 'source';
        const diff = inSource ? null : host().diff;
        const count = inSource ? marks.lines.length : diff ? marks.rows.length : marks.blocks.length;
        if (count === 0) return null;
        marks.at = marks.at < 0 && direction < 0 ? count - 1 : (marks.at + direction + count) % count;
        if (diff) {
          diff.scrollToLine(marks.rows[marks.at]!);
          diff.focus();
        } else if (inSource) {
          const line = marks.lines[marks.at]!;
          host().source?.scrollToLine(line);
          host().source?.select(line, 1);
        } else {
          const block = marks.blocks[marks.at]!;
          block.scrollIntoView({ block: 'center' });
          // Focus, so a screen reader reads the block and its "changed" description.
          block.tabIndex = -1;
          block.focus({ preventScroll: true });
        }
        return { index: marks.at + 1, count };
      },
      scrollToAnchor: (anchor) => {
        if (!anchor) {
          host().renderedScroller.scrollTop = 0;
          return true;
        }
        const target = anchorTarget(anchor);
        target?.scrollIntoView({ block: 'start' });
        return target !== null;
      },
      landOnAnchor: (anchor) => {
        const target = anchor ? anchorTarget(anchor) : null;
        if (!target) return handle.scrollToAnchor(anchor);
        const scroller = host().renderedScroller;
        const lineHeight = Number.parseFloat(getComputedStyle(host().article).lineHeight) || 0;
        const below = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        scroller.scrollTop += below - landingOffset(scroller.clientHeight, lineHeight);
        landedHeading.current = /^H[1-6]$/.test(target.tagName) ? { id: target.id, top: scroller.scrollTop } : null;
        markLanded(landingMark(target));
        return true;
      },
    };
    return handle;
  }, [view, replacing]);

  // Links never navigate the page: every click goes to main as the href written in the document.
  useEffect(() => {
    const root = host().root;
    const onClick = (event: Event) => {
      if (!(event instanceof MouseEvent)) return;
      const link = (event.target as Element | null)?.closest('a[href]');
      if (!link) return;
      event.preventDefault();
      if (event.type === 'auxclick' && event.button !== 1) return;
      linkListener.current?.(link.getAttribute('href')!, {
        background: event.ctrlKey || event.metaKey || event.button === 1,
      });
    };
    // On the container, which also hears right-clicks outside the document's own content.
    const element = container.current!;
    const onMenu = (event: Event) => {
      // Spell check (#52): only Chromium's own menu event carries the misspelt word, so a right-click in
      // the spell-checked editor goes through; main then asks the page for this menu (`documents.spellingMenu`).
      if (event.composedPath().some((node) => node instanceof HTMLElement && node.classList.contains('cm-content') && node.getAttribute('spellcheck') === 'true')) {
        spellingClick.current = performance.now();
        return;
      }
      event.preventDefault();
      const under = event.composedPath()[0];
      const link = under instanceof Element ? under.closest('a[href]')?.getAttribute('href') : null;
      menuListener.current?.(link ?? undefined);
    };
    const onTurn = (event: Event) => {
      turnedTo.current = event.composedPath().includes(host().article) ? 'rendered' : 'source';
    };
    root.addEventListener('click', onClick);
    root.addEventListener('auxclick', onClick);
    root.addEventListener('pointerdown', onTurn);
    root.addEventListener('focusin', onTurn);
    element.addEventListener('contextmenu', onMenu);
    const watch = watchLinks(root, (href) => shownLinkListener.current?.(href));
    linkWatch.current = watch;
    return () => {
      watch.dispose();
      root.removeEventListener('click', onClick);
      root.removeEventListener('auxclick', onClick);
      root.removeEventListener('pointerdown', onTurn);
      root.removeEventListener('focusin', onTurn);
      element.removeEventListener('contextmenu', onMenu);
    };
  }, []);

  const hasContent = useRef(false);
  const diagrams = useRef<Diagrams | null>(null);
  const expandListener = useLatest(onExpandDiagram);
  const imageListener = useLatest(onExpandImage);
  const copyListener = useLatest(onCopyCode);
  const renderedNow = useLatest(rendered);
  const shownScheme = useRef(scheme);
  useEffect(() => () => diagrams.current?.dispose(), []);
  useLayoutEffect(() => {
    if (!rendered) return;
    const documentHost = host();
    const element = documentHost.renderedScroller;
    // New content for the same file (it changed on disk) keeps the reader where they were,
    // anchored to the block at the top of the view, before anything paints (UX F7).
    // A tree or a table keeps its place itself.
    const before = hasContent.current && showsRendered(view) && !waking && !('tree' in rendered) && !('table' in rendered) && !('diff' in rendered) && !documentHost.placed ? placedBlocks(documentHost, element) : null;
    const top = element.scrollTop;
    diagrams.current?.dispose();
    diagrams.current = null;
    onRendering?.();
    if ('html' in rendered) {
      documentHost.setContent(rendered.html);
      // Diagrams drawn before come back at once, before the place is kept below.
      offerCodeCopy(documentHost.article, (text) => copyListener.current?.(text) ?? Promise.resolve(false));
      diagrams.current = attachDiagrams(documentHost.article, {
        scheme: shownScheme.current,
        onExpand: (diagram) => expandListener.current?.(diagram),
      });
    } else if ('tree' in rendered) documentHost.setTree(rendered.tree, rendered.label);
    else if ('table' in rendered) documentHost.setTable(rendered.source, rendered.table, rendered.label, { header: rendered.header });
    else if ('diff' in rendered) documentHost.setDiff(rendered.diff, rendered.label);
    else documentHost.setReaderText(rendered.text);
    if (before) {
      element.scrollTop = keptTopFor(before, top, placedBlocks(documentHost, element), { height: element.scrollHeight, viewport: element.clientHeight });
      element.dataset['reloadedAt'] = String(Date.now());
    }
    hasContent.current = true;
    linkWatch.current?.recheck();
    // A new preview keeps following the pane the reader leads with, not its own adjustment above.
    if (sync.current) sync.current.controller.refresh(sync.current.rendered);
    if (showsRendered(view)) markDocumentPaint();
  }, [rendered]);


  // Links to files that don't exist, as main finds them among the document's own links: marked, never colour alone.
  useEffect(() => {
    if (!rendered || !('html' in rendered) || !onMissingLinks) return;
    let current = true;
    void onMissingLinks().then((missing) => {
      if (!current) return;
      // Each render is a fresh article: only marks to add, never ones to take away.
      const gone = new Set(missing);
      for (const link of host().article.querySelectorAll<HTMLAnchorElement>('a[href]')) {
        if (!gone.has(link.getAttribute('href')!)) continue;
        link.classList.add('galeo-link-missing');
        link.setAttribute('aria-description', 'file not found');
        link.title = link.title ? `${link.title} (file not found)` : 'File not found';
      }
    });
    return () => {
      current = false;
    };
  }, [rendered, onMissingLinks]);

  // Local images wait for main: the page never names a file to load itself (ADR-004).
  useEffect(() => {
    if (!rendered || !('html' in rendered) || !onResolveImage) return;
    let current = true;
    for (const image of host().article.querySelectorAll<HTMLImageElement>('img[data-galeo-src]')) {
      const src = image.dataset['galeoSrc']!;
      void onResolveImage(src).then((result) => {
        if (!current || !image.isConnected) return;
        if (result.kind === 'image') {
          // Larger than an icon, it can open in the viewer once its size is known.
          image.addEventListener('load', () => offerZoom(image, (expand) => imageListener.current?.(expand), result.size), { once: true });
          image.src = result.url;
          return;
        }
        const placeholder = document.createElement('span');
        placeholder.className = 'galeo-image-refused';
        placeholder.textContent = `Image not shown: ${src}`;
        image.replaceWith(placeholder);
      });
    }
    return () => {
      current = false;
    };
  }, [rendered, onResolveImage]);

  // The editor loads the first time a source view shows; until then the rendered view stays.
  const [sourceReady, setSourceReady] = useState(sourceViewLoaded);
  useEffect(() => {
    if (!showsSource(view) || sourceReady) return;
    let current = true;
    void loadSourceView().then(() => current && setSourceReady(true));
    return () => {
      current = false;
    };
  }, [view, sourceReady]);

  const shownSource = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!sourceReady || (!showsSource(view) && !host().source)) return;
    const { grownFrom } = source;
    host().showSource(source.text, source.language, wrap, grownFrom);
    const grown = grownFrom !== undefined && shownSource.current?.length === grownFrom;
    const changed = grown ? source.text.length > grownFrom : shownSource.current !== source.text;
    if (shownSource.current !== null && changed) container.current!.dataset['reloadedAt'] = String(Date.now());
    shownSource.current = source.text;
    if (view === 'source') markDocumentPaint();
  }, [source.text, source.language, source.grownFrom, view, wrap, sourceReady]);

  useLayoutEffect(() => {
    const documentHost = host();
    const previous = shownView.current;
    if (previous === view || (showsSource(view) && !sourceReady)) return;
    const line = showsRendered(previous) ? renderedTopLine(documentHost) : previous === 'source' ? documentHost.source?.topLine() : undefined;
    documentHost.showView(view);
    shownView.current = view;
    if (line === undefined) return;
    // Each pane shown comes in at the reader's place; the rendered one may now scroll elsewhere.
    if (showsSource(view) && previous !== 'source') documentHost.source?.scrollToLine(line);
    if (showsRendered(view)) scrollRenderedTo(documentHost, line);
  }, [view, sourceReady]);

  useLayoutEffect(() => {
    const sourceView = host().source;
    if (!sourceCursor || !sourceReady || !sourceView || !showsSource(view)) return;
    sourceView.select(sourceCursor.line, sourceCursor.column);
  }, [sourceCursor, sourceReady, view]);

  useLayoutEffect(() => {
    host().setSplitRatio(splitRatio);
  }, [splitRatio]);
  const ratioListener = useLatest(onSplitRatio);
  useEffect(() => host().onSplitRatio((ratio) => ratioListener.current?.(ratio)), []);

  // Split keeps both panes on the same block, whichever the reader scrolls (ADR-014). Listening
  // from before the split paints: a scroll in between would be missed, and the panes' first
  // alignment would then take it back.
  useLayoutEffect(() => {
    const documentHost = host();
    const sourceView = documentHost.source;
    if (view !== 'split' || !sourceReady || !sourceView) return;
    const scroller = documentHost.renderedScroller;
    // A table has no blocks to measure: it places fractional lines itself (asked each time, as it
    // may arrive after the split shows).
    const placed = () => (placesFractions(documentHost.placed) ? documentHost.placed : null);
    const rendered: SyncPane = {
      scroller,
      position: () => placed()?.topPosition() ?? lineAtOffset(syncBlocks(documentHost), scroller.scrollTop),
      scrollTo: (line) => {
        const table = placed();
        if (table) table.scrollToPosition(line);
        else scroller.scrollTop = offsetOfLine(syncBlocks(documentHost), line);
      },
    };
    const controller = syncScrolling({ source: { scroller: sourceView.view.scrollDOM, position: sourceView.topPosition, scrollTo: sourceView.scrollToPosition }, rendered });
    sync.current = { controller, rendered };
    return () => {
      controller.stop();
      sync.current = null;
    };
  }, [view, sourceReady]);

  // Whether a split fits: measured as the document area resizes; a hidden tab (no width) keeps its say.
  const narrowListener = useLatest(onNarrow);
  useEffect(() => {
    const element = container.current!;
    let narrow: boolean | null = null;
    const observer = new ResizeObserver(() => {
      const width = element.getBoundingClientRect().width;
      if (width === 0 || (width < SPLIT_MIN_WIDTH) === narrow) return;
      narrow = width < SPLIT_MIN_WIDTH;
      narrowListener.current?.(narrow);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // After the view switch above (a hidden view can't take focus): edit mode makes the source view
  // editable and puts the caret in it; reading makes it read-only again.
  const editListener = useLatest(onEdit);
  const editorFocusedListener = useLatest(onEditorFocused);
  useLayoutEffect(() => {
    const sourceView = host().source;
    if (!sourceReady || !sourceView) return;
    sourceView.setEditable(editable);
    if (!editable || !showsSource(view)) return;
    sourceView.view.focus();
    editorFocusedListener.current?.();
  }, [editable, sourceReady, view]);

  // Vim keys (#51): loaded as soon as they're on, before edit mode, so the first keys typed are Vim's;
  // the hooks are read at each use.
  const vimHooks = useLatest(vim);
  const vimOn = vim !== undefined;
  useEffect(() => {
    if (vimOn) void import('../edit/vim-keys');
  }, [vimOn]);
  useEffect(() => {
    const sourceView = host().source;
    if (!sourceReady || !sourceView) return;
    if (!vimOn) {
      sourceView.setVim(null);
      return;
    }
    let current = true;
    void import('../edit/vim-keys').then(({ vimKeys }) => {
      if (!current) return;
      sourceView.setVim(
        vimKeys({
          save: () => vimHooks.current?.save(),
          paste: (editor, options) => vimHooks.current?.paste(editor, options),
          onMode: (mode) => vimHooks.current?.onMode(mode),
        }),
      );
    });
    return () => {
      current = false;
    };
  }, [vimOn, sourceReady]);

  useLayoutEffect(() => {
    if (sourceReady) host().source?.setSpellCheck(spellCheck);
  }, [spellCheck, sourceReady]);

  // Task boxes (ADR-031): reading, a tick goes to main; in edit mode the preview's boxes tick the editor's text.
  const toggleListener = useLatest(onToggleTask);
  const canToggle = onToggleTask !== undefined;
  useLayoutEffect(() => {
    const on = editable ? sourceReady && host().source !== null : canToggle;
    for (const box of host().article.querySelectorAll<HTMLInputElement>('input[type=checkbox]')) box.disabled = !on;
  }, [rendered, editable, sourceReady, canToggle]);
  useEffect(() => {
    const article = host().article;
    const onChange = (event: Event) => {
      const box = event.target;
      if (!(box instanceof HTMLInputElement) || box.type !== 'checkbox') return;
      const line = Number(box.closest<HTMLElement>('li[data-src-line]')?.dataset['srcLine']);
      if (editing.current) {
        // The source decides: a box whose line is no task item goes back as it was.
        if (!host().source?.toggleTask(line)) box.checked = !box.checked;
        return;
      }
      // The box shows the file: it changes when main has ticked it and the new text is in.
      box.checked = !box.checked;
      if (line) toggleListener.current?.(line);
    };
    article.addEventListener('change', onChange);
    return () => article.removeEventListener('change', onChange);
  }, []);

  // Notes (ADR-041): their blocks tinted after each render, and their lines in the source.
  useLayoutEffect(() => {
    const article = host().article;
    if (rendered && 'html' in rendered) markNotedBlocks(article, notes);
    else clearNotedBlocks(article);
    host().source?.markNotes(notes);
  }, [rendered, notes, view, sourceReady]);
  const notedListener = useLatest(onNotedBlock);
  useEffect(() => {
    const article = host().article;
    const onDown = (event: PointerEvent) => {
      const block = (event.target as Element | null)?.closest?.<HTMLElement>('[data-src-line]');
      clickedLine.current = block ? Number(block.dataset['srcLine']) : null;
      const noted = (event.target as Element | null)?.closest?.<HTMLElement>('.galeo-noted');
      if (noted && event.button === 0) notedListener.current?.(Number(noted.dataset['srcLine']));
    };
    article.addEventListener('pointerdown', onDown);
    return () => article.removeEventListener('pointerdown', onDown);
  }, []);

  // Change marks (ADR-030): on the rendered blocks after each render, and on the source's lines.
  const changeMarks = useRef<{ blocks: HTMLElement[]; lines: number[]; rows: number[]; mostChanged: boolean; at: number }>({ blocks: [], lines: [], rows: [], mostChanged: false, at: -1 });
  const changeMarksListener = useLatest(onChangeMarks);
  useLayoutEffect(() => {
    const marks = changeMarks.current;
    const article = host().article;
    if (rendered && 'html' in rendered && changes) {
      const found = markBlocks(article, changes);
      marks.blocks = found.marks;
      marks.mostChanged = found.mostChanged;
    } else {
      clearBlockMarks(article);
      marks.blocks = [];
      marks.mostChanged = false;
    }
    marks.lines = host().source?.markChanges(changes) ?? [];
    // A diff's rows are its lines: marked as the source's are (ADR-039).
    marks.rows = rendered && 'diff' in rendered ? (host().diff?.markChanges(changes) ?? []) : [];
    marks.at = -1;
    const count = view === 'source' ? marks.lines.length : marks.rows.length || marks.blocks.length;
    changeMarksListener.current?.({ count, mostChanged: marks.mostChanged });
  }, [rendered, changes, view, sourceReady]);
  useEffect(() => {
    const sourceView = host().source;
    if (!sourceReady || !sourceView) return;
    return sourceView.onEdit(() => editListener.current?.());
  }, [sourceReady, view]);
  // Ctrl+click in the source (#175): a file opens in a new tab, as it does from the rendered view with Ctrl,
  // so an edit in progress stays where it is; a place in this document scrolls to it.
  useEffect(() => {
    const sourceView = host().source;
    if (!sourceReady || !sourceView) return;
    return sourceView.onLink({
      follow: (href) => linkListener.current?.(href, { background: !href.startsWith('#') }),
      show: (href) => shownLinkListener.current?.(href),
    });
  }, [sourceReady, view]);

  useLayoutEffect(() => {
    if (!waking || !initialPosition) return;
    const documentHost = host();
    if (view === 'source' && documentHost.source) {
      documentHost.source.scrollToLine(initialPosition.line);
    } else if (showsRendered(view) && rendered && documentHost.placed) {
      documentHost.placed.scrollToLine(initialPosition.line);
    } else if (showsRendered(view) && rendered && (view === 'rendered' || documentHost.source)) {
      const element = documentHost.renderedScroller;
      element.scrollTop = scrollTopFor(initialPosition, placedBlocks(documentHost, element), {
        height: element.scrollHeight,
        viewport: element.clientHeight,
      });
      documentHost.source?.scrollToLine(initialPosition.line);
    } else {
      return;
    }
    setWaking(false);
  }, [waking, initialPosition, view, rendered, source.text, sourceReady]);

  // Report where the reader is once scrolling pauses, from whichever view scrolls. The place is
  // taken at each scroll, while the view is laid out: by the time the report goes, the tab may be
  // hidden, and a hidden view has no layout to measure.
  useEffect(() => {
    const documentHost = host();
    const element = container.current!;
    // In split the rendered pane reports: scroll sync keeps the source on the same block.
    const scroller = view === 'source' ? documentHost.source?.view.scrollDOM : documentHost.renderedScroller;
    if (!scroller) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let latest: ScrollAnchor | null = null;
    const report = () => {
      if (!latest) return;
      // The last reported line, on the element: what tests wait on, and what to look at when a position looks wrong.
      element.dataset['positionLine'] = String(latest.line);
      positionListener.current?.(latest);
    };
    const onScroll = () => {
      const scroll = { top: scroller.scrollTop, height: scroller.scrollHeight, viewport: scroller.clientHeight };
      latest =
        view === 'source' && documentHost.source
          ? { ...anchorAt([], scroll), line: documentHost.source.topLine() }
          : documentHost.placed
            ? { ...anchorAt([], scroll), line: documentHost.placed.topLine() }
            : anchorAt(placedBlocks(documentHost, scroller), scroll);
      clearTimeout(timer);
      timer = setTimeout(report, POSITION_SETTLE_MS);
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      report();
      scroller.removeEventListener('scroll', onScroll);
    };
  }, [view, rendered, sourceReady]);

  // The outline follows the reader: the heading at the top of the view, once per frame of scrolling; a
  // link's heading while the view stays where the link landed it, below the top (#75).
  useEffect(() => {
    if (!onHeading || !showsRendered(view) || !rendered) return;
    const element = host().renderedScroller;
    const article = host().article;
    // A diff's entries are its commits and files: the last one at or above the top line (ADR-039).
    const diffEntries = 'diff' in rendered ? diffOutline(rendered.diff) : null;
    const update = () => {
      if (diffEntries) {
        const top = host().diff?.topLine() ?? 1;
        return onHeading((diffEntries.findLast((entry) => entry.line <= top) ?? diffEntries[0])?.id ?? null);
      }
      const headings = [...article.querySelectorAll<HTMLElement>('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]')].map((heading) => ({
        id: heading.id,
        top: heading.getBoundingClientRect().top,
      }));
      const link = landedHeading.current;
      if (link && link.top === element.scrollTop) return onHeading(link.id);
      landedHeading.current = null;
      onHeading(currentHeading(headings, element.getBoundingClientRect().top));
    };
    update();
    return onFrameScroll(element, update);
  }, [onHeading, view, rendered]);

  // The source view's outline (YAML, TOML) and the entry at the top of the view, as the reader scrolls or edits.
  useEffect(() => {
    const source = host().source;
    if (!onSourceOutline || view !== 'source' || !sourceReady || !source) return;
    let entries: OutlineEntry[] = [];
    const update = () => {
      const top = source.topLine();
      // As for headings: the last entry at or above the top; the first before any is reached.
      onHeading?.((entries.findLast((entry) => entry.line <= top) ?? entries[0])?.id ?? null);
    };
    const show = (next: OutlineEntry[]) => {
      entries = next;
      onSourceOutline(next);
      update();
    };
    let current = true;
    void source.grammar.then(() => current && show(source.outline()));
    const stop = source.onOutline(show);
    const stopScroll = onFrameScroll(source.view.scrollDOM, update);
    return () => {
      current = false;
      stop();
      stopScroll();
    };
  }, [onSourceOutline, onHeading, view, sourceReady]);

  useEffect(() => {
    onWeight?.(contentWeight(rendered, showsSource(view) || host().source ? source.text : null));
  }, [rendered, view, source.text, onWeight]);

  useLayoutEffect(() => {
    const sourceView = host().source;
    if (!follow || view !== 'source' || !sourceView) return;
    sourceView.scrollToEnd();
    return sourceView.onScrollUp(() => onFollowEnded?.());
  }, [follow, view, source.text, onFollowEnded, sourceReady]);

  // After the effects that fill the views: the source editor loads lazily, rendered content arrives late.
  const foundFor = useRef<number | null>(null);
  useEffect(() => {
    if (!pendingFind || foundFor.current === pendingFind.token) return;
    if (showsSource(view) ? !(sourceReady && host().source) : !rendered) return;
    foundFor.current = pendingFind.token;
    onPendingFind?.(active().find(pendingFind.query, { caseSensitive: pendingFind.caseSensitive, line: pendingFind.line }));
  }, [pendingFind, view, sourceReady, rendered]);

  const wentTo = useRef<number | null>(null);
  useEffect(() => {
    if (!pendingLine || wentTo.current === pendingLine.token) return;
    if (showsSource(view) ? !(sourceReady && host().source) : !rendered) return;
    wentTo.current = pendingLine.token;
    goToLine(pendingLine.line, pendingLine.column);
  }, [pendingLine, view, sourceReady, rendered]);

  useLayoutEffect(() => {
    host().setScheme(scheme);
    shownScheme.current = scheme;
    diagrams.current?.setScheme(scheme);
  }, [scheme]);

  return (
    <div
      ref={container}
      className="document-view"
      data-testid="document"
      data-follow={follow ? 'on' : 'off'}
      data-waking={waking || undefined}
      style={zoom === 1 ? undefined : { zoom }}
      // The document area takes focus, for keyboard scrolling and for focus after find (UX §7).
      tabIndex={0}
      role="document"
      aria-label="Document"
    />
  );
}
