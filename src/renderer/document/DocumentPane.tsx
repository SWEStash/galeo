import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { VimHooks, VimMode } from '../edit/vim-keys';
import { exportPdf } from './pdf-export';
import type { DocumentMenuContext } from '../../shared/contracts/ipc';
import type { ChosenEncoding, DocumentContent, Recovered } from '../../shared/contracts';
import { LINK_MAX, type HeadReason, type ImageResult, type SaveResult, type TaskToggleResult } from '../../shared/documents';
import { DiffDialog } from '../edit/DiffDialog';
import type { Editor } from '../edit/editors';
import { workerFormat, type ViewMode } from '../../shared/formats';
import { fileName } from '../../shared/paths';
import { useCommands } from '../commands/useCommands';
import { OutlinePanel } from '../outline/OutlinePanel';
import { useOutline } from '../outline/useOutline';
import type { SeparatorChoice } from '../../shared/csv';
import type { ScrollAnchor, TableDefaults, TableOptions, TabViewState } from '../../shared/tabs';
import type { TabStatus } from '../tabs/store';
import type { RenderClient } from '../worker/client';
import type { OutlineEntry } from '../worker/pipeline/render';
import { DocumentLoading, DocumentState, type DiskChange } from './DocumentState';
import { DocumentView, type DocumentHandle, type RenderedContent } from './DocumentView';
import { FindBar } from './FindBar';
import { findSeedOf, selectedQueries } from './find-seed';
import type { ColorScheme } from './host';
import { FORMAT_NAMES, sourceLanguage } from './formats';
import { useDelayed } from './useDelayed';
import { useLatest } from './useLatest';
import { countWords, plural } from '../../shared/words';
import { ZoomViewer } from './ZoomViewer';
import { pauseOrMax } from './pause-or-max';
import { settleFocus } from './settle-focus';
import { useCsvTable } from './useCsvTable';
import { diffOutline } from './diff-model';
import { useDiff } from './useDiff';
import { useJsonTree } from './useJsonTree';
import { anchorLine } from './anchor-line';
import { useRenderedHtml } from './useRenderedHtml';
import { afterToggleSource, afterToggleSplit, shownView, viewForEditing, type SingleView, type ViewToggle } from './view-modes';
import type { EditRequest, FindRequest } from './requests';
import { countLines, DISK_UNSAVED, formatView, notSaved } from './pane-model';
import { useChangeMarks, type KeptMarks } from './useChangeMarks';
import { useNotesPanel } from '../outline/useOutline';
import { notesMarkdown } from '../notes/copy-text';
import { NotesPanel } from '../notes/NotesPanel';
import type { NoteTarget } from '../notes/note-target';
import { useNotes, type KeptNotes } from '../notes/useNotes';
import { useFind } from './useFind';
import { GoToLineBar } from './GoToLineBar';
import { useZoomViewer } from './useZoomViewer';
import { DocumentBanners } from './DocumentBanners';

/** A render slower than this shows the loading skeleton (UX: nothing flashes under 150 ms). */
const LOADING_DELAY_MS = 150;

/** A render this long offers Cancel (ADR-020). */
const CANCEL_AFTER_MS = 5000;



export interface DocumentPaneProps {
  /** The tab the pane shows a document in: change marks keep what it last showed (ADR-030). */
  tabId: string;
  content: DocumentContent;
  client: RenderClient | null;
  scheme: ColorScheme;
  /** Only the shown tab's pane hears the keyboard. */
  active: boolean;
  /** An anchor to scroll to once the document is shown; `onAnchorShown` confirms it. */
  pendingAnchor: { anchor: string; token: number } | null;
  /** A line to go to in the view showing (#88); a new token goes again. */
  pendingLine?: { line: number; column?: number; token: number } | null;
  /** Main's side of change marks: kept across restarts, and the last commit (ADR-040). */
  keptMarks?: KeptMarks | undefined;
  /** Main's side of notes: the file's notes, kept per profile (ADR-041). */
  keptNotes?: KeptNotes | undefined;
  /** A match chosen in find in all tabs, to open the find bar on; a new token opens it again. */
  findRequest?: FindRequest | null | undefined;
  /** `findRequest` was taken. */
  onFindShown?: (() => void) | undefined;
  onAnchorShown: () => void;
  /** `unsaved`: the text has edits main hasn't seen, which may be why it doesn't know the link. */
  onLink: (href: string, options: { background: boolean; unsaved: boolean }) => void;
  onResolveImage: (src: string) => Promise<ImageResult>;
  onHistory: (direction: 'back' | 'forward') => void;
  /** Where to be once shown (a tab waking up, or back in its history). */
  initialPosition: ScrollAnchor | null;
  onPosition: (position: ScrollAnchor) => void;
  onWeight: (bytes: number) => void;
  /** Content is about to go in (crash recovery's breadcrumb). */
  onRendering: () => void;
  /** What the tab bar and status bar show about this document. */
  onStatus: (status: TabStatus) => void;
  onChooseEncoding: (encoding: ChosenEncoding | null) => void;
  /** Main's menu for the document (right-click, or a state's "File actions…"). */
  /** The document's right-click menu; `tree`: a JSON tree shows. */
  onLinkShown: (href: string | null) => void;
  onContextMenu: (context: DocumentMenuContext) => void;
  onClose: () => void;
  /** The tab's zoom; it scales the document only. */
  zoom: number;
  /** How the reader last showed this document (a restored tab keeps its view and follow state). */
  initialViewState: TabViewState;
  /** The reader chose another view, or started or stopped following a log. */
  onViewState: (state: TabViewState) => void;
  /** Main's word on edit mode for this tab (Ctrl+E, ADR-013); a new token is a new request. */
  editRequest: EditRequest | null;
  /** Main asks for the document menu, after a right-click in the spell-checked editor (#52); counts up. */
  menuRequest: number;
  /** Saves the edited text, naming the version it was loaded from. */
  onSave: (text: string, base: string | null) => Promise<SaveResult>;
  /** The tab in edit mode now has unsaved changes, or no longer has. */
  onDirty: (dirty: boolean) => void;
  /** The page left edit mode: main takes the grant back. */
  onLeaveEdit: () => void;
  /** A short message for the status bar. */
  onMessage: (message: string) => void;
  /** While in edit mode, what close and quit can do with the edits; null once out of it. */
  onEditor: (editor: Editor | null) => void;
  /** Leaving edit mode with unsaved changes: asks the reader; true once they are saved or discarded. */
  onConfirmLeave: () => Promise<boolean>;
  /** Hands main the unsaved text, kept in memory for a renderer crash (ADR-013). */
  onKeep: (text: string, base: string | null) => void;
  /** How a table reads when its tab has no choice of its own: the settings (ADR-021). */
  tableDefaults: TableDefaults;
  /** Vim keys in edit mode (#51): the setting. */
  vimKeys: boolean;
  /** Spell check in edit mode (#52): the setting. */
  spellCheck: boolean;
  /** Unsaved text main kept from before a crash: the pane opens in edit mode with it. */
  recovered: Recovered['kept'];
  /** Reads the file again (a save found it changed, or wrote it back after it was gone). */
  onReread: () => void;
  /** Main's list of the document's links to files that don't exist (broken link marks). */
  onMissingLinks: () => Promise<string[]>;
  /** Reading: asks main to tick the task box on a line of the version the page loaded (ADR-031). */
  onToggleTask: (line: number, base: string) => Promise<TaskToggleResult>;
}

/** What the status bar says when a task box couldn't be ticked (ADR-031). */
const TICK_FAILURES: Record<Extract<TaskToggleResult, { kind: 'refused' | 'failed' }>['reason'], string> = {
  'no-input': "Couldn't tick the box: try again",
  editing: 'In edit mode, tick in the rendered view',
  'not-a-task': "This box isn't a task item in the file",
  'not-in-place': "This file's line endings or encoding can't be kept: tick it in edit mode",
  unavailable: "galeo couldn't change the file just now",
  'no-permission': 'No permission to change this file',
  'too-large': 'This file is too large to change',
  'not-a-file': "Couldn't save the tick",
};

function tickNotSaved(result: Exclude<TaskToggleResult, { kind: 'saved' }>): string {
  if (result.kind === 'conflict') return 'The file changed on disk: tick again once it shows';
  if (result.kind === 'unencodable') return "Couldn't save the tick";
  return TICK_FAILURES[result.reason];
}

/** Unsaved text goes to main once typing pauses this long. */
const KEEP_MS = 1000;

/** Why the marks can't compare with the last commit (ADR-040), as the status bar says it. */
const HEAD_REASONS: Record<HeadReason, string> = {
  'no-git': 'No git to compare with',
  'not-repo': 'Not in a git repository',
  'not-committed': 'Not in the last commit',
  'too-large': 'Too large to compare',
  failed: "Couldn't read the last commit",
};

/** Split while editing re-renders once typing pauses this long, and at least this often (ADR-014). */
const PREVIEW_TIMING = { pauseMs: 150, maxMs: 1000 };

/**
 * One document and everything about how it's shown: its view, banners, find and keys. The
 * window gives it a fresh key per navigation, so another document starts from its defaults; a
 * new version of the same file arrives as new `content` and keeps them.
 */
export function DocumentPane({
  tabId,
  content,
  client,
  scheme,
  active,
  pendingAnchor,
  pendingLine = null,
  keptMarks,
  keptNotes,
  findRequest = null,
  onFindShown,
  onAnchorShown,
  onLink,
  onResolveImage,
  onHistory,
  initialPosition,
  onPosition,
  onWeight,
  onRendering,
  onStatus,
  onChooseEncoding,
  onLinkShown,
  onContextMenu,
  onClose,
  zoom,
  initialViewState,
  onViewState,
  editRequest,
  menuRequest,
  onSave,
  onDirty,
  onLeaveEdit,
  onMessage,
  onEditor,
  onConfirmLeave,
  onKeep,
  recovered,
  onReread,
  onToggleTask,
  onMissingLinks,
  tableDefaults,
  vimKeys,
  spellCheck,
}: DocumentPaneProps) {
  const [dirty, setDirty] = useState(false);
  const dirtyNow = useRef(false);
  // Unsaved edits stay in the editor whatever the file on disk turns into: the pane keeps showing
  // the last text read until the edits are saved or discarded (UX F12).
  const [held, setHeld] = useState(false);
  const lastReady = useRef<Extract<DocumentContent, { state: 'ready' }> | null>(null);
  if (content.state === 'ready') lastReady.current = content;
  const ready = content.state === 'ready' ? content : held ? lastReady.current : null;
  // The document's own opening view until the user toggles it.
  const [chosenView, setChosenView] = useState<ViewMode | null>(initialViewState.view ?? null);
  const [renderAnyway, setRenderAnyway] = useState(false);
  const [wrap, setWrap] = useState(false);
  const [follow, setFollow] = useState(initialViewState.follow === true);
  // The source pane's share of a split (ADR-014), kept with the view state once moved.
  const [ratio, setRatio] = useState(initialViewState.ratio ?? 0.5);
  const [narrow, setNarrow] = useState(false);
  // The reader's table options for this tab, kept with its view state (ADR-021).
  const [tableOptions, setTableOptions] = useState<TableOptions>(initialViewState.table ?? {});
  // What change marks compare with: the last look (ADR-030) or the last commit (ADR-040).
  const [compare, setCompare] = useState<'look' | 'head'>(initialViewState.compare ?? 'look');
  const shape = ready ? formatView(ready.format, tableOptions.asTable === true) : null;
  const views = shape?.views ?? null;
  const format = ready ? workerFormat(ready.format) : null;
  const article = format !== null;
  const reader = shape?.reader === true;
  const json = shape?.tree === true;
  const patch = shape?.diff === true;
  const asTable = shape?.asTable === true;
  const tabular = shape?.table === true;
  const separatorChoice = tableOptions.separator ?? tableDefaults.separator;
  const header = tableOptions.header ?? tableDefaults.header;
  const renderable = shape?.renderable === true;
  const splittable = shape?.splittable === true;
  const wantedView = (chosenView === 'split' && !splittable ? null : chosenView) ?? ready?.view ?? 'rendered';
  // Editing, the rendered view (in split, or alone: #78) shows the editor's text rather than the file's (ADR-014).
  const [previewText, setPreviewText] = useState<string | null>(null);
  const markdown = ready && article ? (previewText ?? ready.text) : null;
  // Over the render limit, it opens as source: rendering it is the reader's request (UX §4).
  const render = useRenderedHtml(client, markdown, wantedView !== 'source', { readerAsked: ready?.banner === 'too-large', live: previewText !== null, format: format ?? 'markdown' });
  // JSON's tree: indexed by the worker, drawn by the page (ADR-018).
  const jsonTree = useJsonTree(client, json && ready ? (previewText ?? ready.text) : null, wantedView !== 'source');
  const treeFailed = jsonTree.status === 'invalid' || jsonTree.status === 'too-large' || jsonTree.status === 'failed';
  const treeModel = jsonTree.status === 'ready' || jsonTree.status === 'pending' ? jsonTree.model : null;
  // Invalid JSON opens as source with the cursor where it breaks (UX F14); a new reading moves it there again.
  const invalidAt = jsonTree.status === 'invalid' ? jsonTree : null;
  const sourceCursor = useMemo(
    () => (invalidAt ? { line: invalidAt.line, column: invalidAt.column } : null),
    [invalidAt?.line, invalidAt?.column, ready?.text],
  );
  // CSV/TSV's table: read by the worker on its own budget, drawn by the page (ADR-018, ADR-020); in
  // edit mode it follows the editor's text.
  const csvTable = useCsvTable(client, tabular && ready ? (previewText ?? ready.text) : null, wantedView !== 'source', {
    // Auto keeps a .tsv on tabs; anything else is sniffed (ADR-021).
    separator: separatorChoice !== 'auto' ? separatorChoice : (shape?.separator ?? 'sniff'),
    readerAsked: ready?.banner === 'too-large',
    live: previewText !== null,
  });
  const tableFailed = csvTable.status === 'too-large' || csvTable.status === 'failed';
  // A patch's diff: read by the worker, drawn by the page (ADR-039). With no file in it, it is source.
  const patchDiff = useDiff(client, patch && ready ? (previewText ?? ready.text) : null, wantedView !== 'source');
  const diffFailed = patchDiff.status === 'none' || patchDiff.status === 'too-large' || patchDiff.status === 'failed';
  const diffModel = patchDiff.status === 'ready' || patchDiff.status === 'pending' ? patchDiff.model : null;
  const shownTable = csvTable.status === 'ready' || csvTable.status === 'pending' || csvTable.status === 'paused' ? csvTable : null;
  // A document that failed to render shows its source instead.
  const layout = wantedView !== 'source' && (render.status === 'failed' || treeFailed || tableFailed || diffFailed) ? 'source' : wantedView;
  // What Ctrl+\ goes back to from split.
  const lastSingle = useRef<SingleView>('rendered');
  if (layout !== 'split') lastSingle.current = layout;
  const waiting =
    wantedView === 'rendered' &&
    ((render.status === 'pending' && render.html === null) || (jsonTree.status === 'pending' && treeModel === null) || (patchDiff.status === 'pending' && diffModel === null) || (csvTable.status === 'pending' && csvTable.table === null));
  const loading = useDelayed(waiting, LOADING_DELAY_MS);
  const cancellable = useDelayed(waiting, CANCEL_AFTER_MS);
  const cancelRender = () => {
    render.cancel();
    jsonTree.cancel();
    patchDiff.cancel();
    csvTable.cancel();
  };
  const rendered = useMemo<RenderedContent | null>(() => {
    if (ready && tabular) return shownTable?.table ? { table: shownTable.table, source: shownTable.text, label: fileName(ready.path), header } : null;
    if (ready && reader) return { text: ready.text };
    if (ready && json) return treeModel ? { tree: treeModel, label: fileName(ready.path) } : null;
    if (ready && patch) return diffModel ? { diff: diffModel, label: fileName(ready.path) } : null;
    return render.html === null ? null : { html: render.html };
  }, [ready, reader, json, treeModel, patch, diffModel, tabular, shownTable?.table, shownTable?.text, header, render.html]);
  const endFollow = useCallback(() => setFollow(false), []);
  const showRendered = useCallback(() => {
    setRenderAnyway(true);
    setChosenView('rendered');
  }, []);

  const documentHandle = useRef<DocumentHandle>(null);

  // Edit mode (ADR-013). While the text has unsaved changes, the editor keeps it: a new read of
  // the file (it changed on disk) neither replaces it nor becomes the version a save names.
  const [editing, setEditing] = useState(false);
  // Ctrl+H from the rendered view in edit mode (#78), or granting edit mode on a reading tab (ADR-038):
  // the replace row opens once the editor shows and took the caret, so the find field keeps the focus.
  const replacePending = useRef(false);
  // What changed since the reader last looked (ADR-030): rendered Markdown and the source view, not logs.
  const changeMarks = useChangeMarks({
    tabId,
    path: ready?.path ?? '',
    text: ready?.text ?? null,
    version: ready?.version ?? null,
    active,
    editing,
    encoding: ready?.encoding ?? null,
    compare,
    kept: keptMarks,
  });
  const shownChanges = ready && ready.format !== 'log' ? changeMarks.ranges : null;
  const [changeCount, setChangeCount] = useState({ count: 0, mostChanged: false });
  // A split in a window too narrow for it shows one view; the toggles still act on the split.
  const view = shownView(layout, { narrow, editing });
  const live = editing && (view === 'rendered' || (view === 'split' && splittable));
  const liveNow = useLatest(live);
  const preview = useMemo(() => pauseOrMax(() => setPreviewText(documentHandle.current?.sourceText() ?? null), PREVIEW_TIMING), []);
  useEffect(() => {
    // Into live: the preview starts from the editor's text as it is; out of it, from the file's.
    if (live) setPreviewText(documentHandle.current?.sourceText() ?? null);
    else {
      preview.cancel();
      setPreviewText(null);
    }
  }, [live, preview]);
  useEffect(() => () => preview.cancel(), [preview]);
  const edits = useRef(0);
  const [pinnedText, setPinnedText] = useState('');
  const base = useRef(ready?.version ?? null);
  const readText = useRef(ready?.text ?? '');
  readText.current = ready?.text ?? '';
  const readVersion = useRef(ready?.version ?? null);
  readVersion.current = ready?.version ?? null;
  // A new read while the edits are unsaved is a change on disk: the bar asks what to do with it.
  const [disk, setDiskShown] = useState<DiskChange | null>(null);
  const diskNow = useRef<DiskChange | null>(null);
  const setDisk = (next: DiskChange | null) => {
    diskNow.current = next;
    setDiskShown(next);
  };
  const assess = (read: DocumentContent) => {
    if (!dirtyNow.current) setDisk(null);
    else if (read.state === 'ready') setDisk(read.version === base.current ? null : 'disk-changed');
    else if (read.state === 'missing') setDisk(base.current === null ? null : 'disk-deleted');
    else setDisk('disk-unreadable');
  };
  useEffect(() => {
    if (content.state === 'ready' && !dirtyNow.current) {
      base.current = content.version;
      // With nothing unsaved the editor takes the new read: a live preview shows it too.
      if (liveNow.current) setPreviewText(content.text);
    }
    if (!dirtyNow.current) setHeld(false);
    assess(content);
  }, [content]);
  const markDirty = (next: boolean) => {
    if (next && !dirtyNow.current) {
      setPinnedText(readText.current);
      setHeld(true);
    }
    if (!next) setDisk(null);
    dirtyNow.current = next;
    setDirty(next);
  };
  const keepListener = useLatest(onKeep);
  const keepTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const keepNow = useCallback(() => {
    clearTimeout(keepTimer.current);
    const text = documentHandle.current?.sourceText();
    if (dirtyNow.current && text != null) keepListener.current(text, base.current);
  }, []);
  const edited = useCallback(() => {
    edits.current++;
    if (liveNow.current) preview.poke();
    if (finding.current) recountFind();
    if (!dirtyNow.current) markDirty(true);
    clearTimeout(keepTimer.current);
    keepTimer.current = setTimeout(keepNow, KEEP_MS);
  }, [keepNow]);
  useEffect(() => () => clearTimeout(keepTimer.current), []);
  // Back from a crash with unsaved text: edit mode again, that text, still unsaved, still against
  // the version it was loaded from.
  useEffect(() => {
    if (!recovered || !ready) return;
    base.current = recovered.base;
    setPinnedText(recovered.text);
    dirtyNow.current = true;
    setDirty(true);
    setHeld(true);
    setEditing(true);
    setChosenView((current) => viewForEditing(current ?? 'source'));
    assess(content);
  }, [recovered, ready !== null]);
  const reportedDirty = useRef(false);
  useEffect(() => {
    if (dirty === reportedDirty.current) return;
    reportedDirty.current = dirty;
    onDirty(dirty);
  }, [dirty, onDirty]);
  useEffect(() => {
    if (!editRequest) return;
    // Main refuses a file it didn't read as text with content (ADR-015); there is no grant to give back.
    if (editRequest.edit === 'refused') return onMessage("This file can't be edited");
    if (editRequest.edit === 'granted') {
      if (!ready) {
        onLeaveEdit();
        onMessage("This file can't be edited");
        return;
      }
      setEditing(true);
      setChosenView(viewForEditing(layout));
      if (editRequest.replace) replacePending.current = true;
    } else if (dirtyNow.current) {
      void onConfirmLeave().then((left) => {
        if (!left) return;
        setEditing(false);
        onLeaveEdit();
      });
    } else {
      setEditing(false);
      onLeaveEdit();
    }
    // Only a new request acts; the callbacks may change on any render.
  }, [editRequest?.token]);
  /** True once the text is on disk and nothing typed meanwhile is left unsaved. */
  const save = async (): Promise<boolean> => {
    const text = documentHandle.current?.sourceText();
    if (!ready || text == null) return false;
    if (diskNow.current) {
      onMessage(DISK_UNSAVED[diskNow.current]);
      return false;
    }
    const editsAtSave = edits.current;
    const result = await onSave(text, base.current);
    if (result.kind !== 'saved') {
      if (result.kind === 'refused' && result.reason === 'not-editable') setEditing(false);
      onMessage(notSaved(result, ready.encoding));
      // A change the watcher hasn't reported yet: reading it brings up the bar.
      if (result.kind === 'conflict') onReread();
      return false;
    }
    base.current = result.version;
    onMessage('Saved');
    // The pane shows the file as it is now: the saved text, or the file written back after it was gone.
    onReread();
    // Typing during the save stays unsaved.
    if (edits.current !== editsAtSave) return false;
    markDirty(false);
    return true;
  };
  /** Drops the edits: the editor shows the file as last read, and a save names that version. */
  const discard = () => {
    documentHandle.current?.replaceSource(readText.current);
    // The file's text replaces the edits without an edit: a live preview shows it now too.
    if (liveNow.current) setPreviewText(readText.current);
    base.current = readVersion.current;
    markDirty(false);
    setHeld(false);
  };
  /** The reader's edits stand against the file as it is now: the next save writes over it (or back). */
  const keepMine = () => {
    base.current = content.state === 'ready' ? content.version : null;
    setDisk(null);
  };
  /** Their file replaces the edits; one that can't be shown as text leaves edit mode. */
  const loadTheirs = () => {
    discard();
    if (content.state === 'ready') return;
    setEditing(false);
    onLeaveEdit();
  };
  // Show diff: the reader's text as it was when they asked, against the file on disk.
  const [diff, setDiff] = useState<string | null>(null);
  // After a choice the bar is gone, and with it the button that had focus (or the diff's Show diff
  // button its modal would restore focus to): focus goes back to the editor.
  const [refocus, setRefocus] = useState(0);
  const choose = (choice: () => void) => () => {
    choice();
    setRefocus((n) => n + 1);
  };
  const closeDiff = (choice?: () => void) => {
    if (choice) choose(choice)();
    setDiff(null);
  };
  useEffect(() => {
    if (refocus === 0) return;
    return settleFocus(() => documentHandle.current?.focus());
  }, [refocus]);
  const diskActions: Record<DiskChange, { label: string; onAction: () => void }[]> = {
    'disk-changed': [
      { label: 'Show diff', onAction: () => setDiff(documentHandle.current?.sourceText() ?? pinnedText) },
      { label: 'Keep mine', onAction: choose(keepMine) },
      { label: 'Load theirs', onAction: choose(loadTheirs) },
    ],
    'disk-deleted': [
      { label: 'Keep mine', onAction: choose(keepMine) },
      {
        label: 'Save again',
        onAction: choose(() => {
          keepMine();
          void actions.current.save();
        }),
      },
    ],
    'disk-unreadable': [{ label: 'Load theirs', onAction: choose(loadTheirs) }],
  };
  const actions = useLatest({ save, discard });
  // Vim keys (#51): `:w` saves as Ctrl+S does; `"+p` has main paste (the page can't read the clipboard).
  const [vimMode, setVimMode] = useState<VimMode | null>(null);
  const vim = useMemo<VimHooks | undefined>(
    () =>
      vimKeys
        ? {
            save: () => void actions.current.save(),
            paste: (editor, { after }) => {
              const head = editor.state.selection.main.head;
              if (after && head < editor.state.doc.lineAt(head).to) editor.dispatch({ selection: { anchor: head + 1 } });
              void window.galeo.documents.paste(tabId).catch(() => onMessage("Couldn't paste"));
            },
            onMode: setVimMode,
          }
        : undefined,
    [vimKeys, tabId, actions, onMessage],
  );
  useEffect(() => {
    if (!editing) return;
    onEditor({ save: () => actions.current.save(), discard: () => actions.current.discard(), focus: () => documentHandle.current?.focus(), keepNow });
    return () => onEditor(null);
  }, [editing, onEditor]);
  const { viewer, expandDiagram, expandImage, closeViewer } = useZoomViewer(active);
  const { find, findSeed, findResult, setFindResult, replaced, openFind, openFindOn, endReplace, runFind, stepFind, recountFind, replaceMatch, replaceAll, closeFind } = useFind(documentHandle);
  // Go to line (Ctrl+G, #88): open, and a token that refocuses its field; it takes the find bar's place.
  const [goTo, setGoTo] = useState<{ open: boolean; token: number }>({ open: false, token: 0 });
  const closeGoTo = useCallback(() => {
    setGoTo((current) => ({ ...current, open: false }));
    documentHandle.current?.focus();
  }, []);
  const finding = useLatest(find.open && find.query !== '');

  // The outline: open for the window, shown by the active pane only. Markdown's comes with its
  // rendered view; a format with no rendered view (YAML, TOML) has its source's.
  const [outlineOpen, setOutlineOpen] = useOutline();
  const [focusOutline, setFocusOutline] = useState(false);
  const [heading, setHeading] = useState<string | null>(null);
  const [sourceEntries, setSourceEntries] = useState<OutlineEntry[]>([]);
  const sourceOutlined = views?.outline === true && views.rendered === 'none';
  const outlined = views?.outline === true && (sourceOutlined ? view === 'source' : view === 'rendered' || view === 'split');
  const showsOutline = active && outlineOpen && outlined;
  const closeOutline = useCallback(() => {
    setOutlineOpen(false);
    setFocusOutline(false);
    documentHandle.current?.focus();
  }, [setOutlineOpen]);
  // A diff's outline: its commits and files, from the rows (ADR-039).
  const diffEntries = useMemo(() => (diffModel ? diffOutline(diffModel) : null), [diffModel]);
  const outlineEntries = diffEntries ?? (sourceOutlined ? sourceEntries : render.outline);
  const goToHeading = useCallback(
    (id: string) => {
      const line = diffEntries ? diffEntries.find((entry) => entry.id === id)?.line : sourceOutlined ? sourceEntries.find((entry) => entry.id === id)?.line : undefined;
      if (line !== undefined) documentHandle.current?.scrollToLine(line);
      else documentHandle.current?.scrollToAnchor(id);
      setHeading(id);
    },
    [sourceOutlined, sourceEntries, diffEntries],
  );

  // Notes (ADR-041): the file's, placed in each text read; the panel is the window's, shown by the active
  // pane only. Rendered and source views take notes; the JSON tree, the table, a diff and logs don't.
  const notes = useNotes({ text: ready && ready.format !== 'log' ? ready.text : null, kept: keptNotes, say: onMessage });
  const [notesOpen, setNotesOpen] = useNotesPanel();
  const [focusNotes, setFocusNotes] = useState(false);
  const [pendingNote, setPendingNote] = useState<NoteTarget | null>(null);
  // The note of the tinted block the reader last clicked, marked in the panel.
  const [currentNote, setCurrentNote] = useState<string | null>(null);
  const showNoteAt = useCallback(
    (line: number) => setCurrentNote(notes.notes.find((note) => !note.gone && note.line <= line && line <= note.end)?.id ?? null),
    [notes.notes],
  );
  const takesNotes = ready !== null && ready.format !== 'log';
  const notable = takesNotes && (view === 'source' || view === 'split' || (view === 'rendered' && article && !json && !tabular && !patch));
  const showsNotes = active && notesOpen && takesNotes;
  const shownNotes = useMemo(() => notes.notes.filter((note) => !note.gone), [notes.notes]);
  const closeNotes = useCallback(() => {
    setNotesOpen(false);
    setFocusNotes(false);
    setPendingNote(null);
    documentHandle.current?.focus();
  }, [setNotesOpen]);
  const copyNotes = () => {
    if (!ready) return;
    if (notes.notes.length === 0) return onMessage('No notes to copy');
    const count = plural(notes.notes.length, 'note', 'notes');
    void navigator.clipboard.writeText(notesMarkdown(ready.path, notes.notes)).then(
      () => onMessage(`Copied ${count}`),
      () => onMessage("Couldn't copy the notes"),
    );
  };

  // In a text field (the find bar), End and Alt+arrows edit the text; they don't move the document.
  const history = (direction: 'back' | 'forward') => ({ typing }: { typing: boolean }) => {
    if (typing) return false;
    onHistory(direction);
    return true;
  };
  const toggle = (next: ViewToggle) => {
    if ('refused' in next) onMessage(next.refused);
    else setChosenView(next.view);
    return true;
  };
  const step = (direction: 1 | -1) => () => {
    if (!find.open) return false;
    stepFind(direction);
    return true;
  };
  // A task box ticked while reading (ADR-031): main writes it; the new text is the reader's own, not a change to mark.
  const toggleTask = (line: number) => {
    if (!ready) return;
    void onToggleTask(line, ready.version).then((result) => {
      if (result.kind !== 'saved') return onMessage(tickNotSaved(result));
      changeMarks.acceptNext(result.version);
      onReread();
    });
  };
  // F7 / Shift+F7: the next or previous change mark, said aloud through the status bar (ADR-030).
  const goToChange = (direction: 1 | -1) => () => {
    if (!ready) return false;
    const at = documentHandle.current?.stepChange(direction);
    onMessage(at ? `Change ${at.index} of ${at.count}` : 'No changes since you last looked');
    return true;
  };
  // Table options (ADR-021): from the palette, or the status bar's Table options menu, which runs
  // these commands. A new separator reads the table again; the header only redraws it.
  const separatorCommand = (separator: SeparatorChoice) => () => {
    if (!tabular) return false;
    setTableOptions((current) => ({ ...current, separator }));
    return true;
  };
  const tableCommands = {
    tableSeparatorAuto: separatorCommand('auto'),
    tableSeparatorComma: separatorCommand(','),
    tableSeparatorSemicolon: separatorCommand(';'),
    tableSeparatorTab: separatorCommand('\t'),
    tableSeparatorPipe: separatorCommand('|'),
    toggleTableHeader: () => {
      if (!tabular) return false;
      setTableOptions((current) => ({ ...current, header: !header }));
      return true;
    },
    resetTableOptions: () => {
      if (!tabular) return false;
      if (asTable) setChosenView(null);
      setTableOptions({});
      return true;
    },
    showAsTable: () => {
      if (!ready) return false;
      // Its format draws a rendered view of its own instead of a table (ADR-021).
      if (!formatView(ready.format, true).table) {
        onMessage(`${FORMAT_NAMES[ready.format]} files have their own view (Ctrl+U)`);
        return true;
      }
      if (!tabular) setTableOptions((current) => ({ ...current, asTable: true }));
      // Edit mode keeps the editor: the table comes beside it.
      setChosenView(editing ? 'split' : 'rendered');
      return true;
    },
  };
  useCommands(
    {
      toggleSource: () => renderable && toggle(afterToggleSource(layout, { editing })),
      toggleSplit: () => ready !== null && toggle(afterToggleSplit(layout, { splittable, lastSingle: lastSingle.current, formatName: FORMAT_NAMES[ready.format] })),
      viewRendered: () => {
        if (!renderable) return false;
        if (view !== 'rendered') toggle({ view: 'rendered' });
        return true;
      },
      viewSource: () => {
        if (!ready) return false;
        if (view !== 'source') toggle({ view: 'source' });
        return true;
      },
      viewSplit: () => ready !== null && toggle(splittable ? { view: 'split' } : { refused: `No split view for ${FORMAT_NAMES[ready.format]} files` }),
      toggleFollow: () => {
        if (!views?.follow) return false;
        setFollow((current) => !current);
        return true;
      },
      toggleWrap: () => {
        if (view === 'rendered') return false;
        setWrap((current) => !current);
        return true;
      },
      followEnd: ({ typing }) => {
        if (!views?.follow || typing) return false;
        setFollow(true);
        return true;
      },
      goToLine: () => {
        if (!ready) return false;
        if (find.open) closeFind();
        setGoTo((current) => ({ open: true, token: current.token + 1 }));
        return true;
      },
      find: () => {
        if (!ready) return false;
        setGoTo((current) => ({ ...current, open: false }));
        // The tree and the table draw only the rows in view: their text is searched in the source.
        if ((json || tabular) && view === 'rendered') {
          onMessage('Find works in the source view (Ctrl+U)');
          return true;
        }
        // Text selected on one line is the query, searched from there (#70); not while in the find field.
        const selected = document.activeElement instanceof HTMLInputElement ? null : documentHandle.current?.selection();
        const query = findSeedOf(selected?.text ?? null);
        if (query) openFindOn({ query, caseSensitive: find.caseSensitive, line: selected?.line });
        else openFind();
        return true;
      },
      findReplace: () => {
        if (!ready) return false;
        if (!editing) onMessage('Find and replace works in edit mode (Ctrl+E)');
        else if (view === 'rendered') {
          // Replacing is the editor's: from the rendered view alone, back to it first (#78).
          setChosenView('source');
          replacePending.current = true;
        } else openFind({ replace: true });
        return true;
      },
      findNext: step(1),
      findPrevious: step(-1),
      nextChange: goToChange(1),
      previousChange: goToChange(-1),
      compareWithHead: () => {
        if (!ready || ready.format === 'log') return false;
        setCompare('head');
        return true;
      },
      compareWithLook: () => {
        if (!ready || ready.format === 'log') return false;
        setCompare('look');
        return true;
      },
      clearChangeMarks: () => {
        if (!ready) return false;
        changeMarks.clear();
        return true;
      },
      back: history('back'),
      forward: history('forward'),
      save: () => {
        if (!editing) return false;
        void save();
        return true;
      },
      expandAll: () => {
        const tree = view === 'rendered' ? documentHandle.current?.tree() : null;
        if (!tree) return false;
        tree.expandAll();
        return true;
      },
      collapseAll: () => {
        const tree = view === 'rendered' ? documentHandle.current?.tree() : null;
        if (!tree) return false;
        tree.collapseAll();
        return true;
      },
      ...tableCommands,
      exportPdf: () => {
        const printable = article && view !== 'source' ? documentHandle.current?.printable() : null;
        if (!printable) {
          if (ready) onMessage('Export to PDF works on a rendered Markdown document');
          return ready !== null;
        }
        void exportPdf(tabId, printable, onMessage);
        return true;
      },
      copyRichText: () => {
        const rich = article && view !== 'source' ? documentHandle.current?.richText() : null;
        if (!rich) {
          if (ready) onMessage('Copy as rich text works on a rendered Markdown document');
          return ready !== null;
        }
        const item = new ClipboardItem({ 'text/html': new Blob([rich.html], { type: 'text/html' }), 'text/plain': new Blob([rich.text], { type: 'text/plain' }) });
        void navigator.clipboard.write([item]).then(
          () => onMessage('Copied as rich text'),
          () => onMessage("Couldn't copy the document"),
        );
        return true;
      },
      copyJsonPath: () => {
        const tree = view === 'rendered' ? documentHandle.current?.tree() : null;
        if (!tree || !treeModel) return false;
        const path = treeModel.path(tree.focusedNode());
        void navigator.clipboard.writeText(path).then(
          () => onMessage(`Copied ${path}`),
          () => onMessage("Couldn't copy the path"),
        );
        return true;
      },
      addNote: () => {
        if (!takesNotes) return false;
        if (!notable) {
          onMessage('Notes work in the rendered and source views');
          return true;
        }
        const target = documentHandle.current?.noteTarget() ?? null;
        if (!target) {
          onMessage('Select text or click a block, then add a note');
          return true;
        }
        setPendingNote(target);
        setNotesOpen(true);
        return true;
      },
      toggleNotes: () => {
        if (!takesNotes) return false;
        if (notesOpen) closeNotes();
        else {
          setNotesOpen(true);
          setFocusNotes(true);
        }
        return true;
      },
      copyNotes: () => {
        if (!takesNotes) return false;
        copyNotes();
        return true;
      },
      clearNotes: () => {
        if (!takesNotes) return false;
        notes.clear();
        onMessage('Cleared the notes');
        return true;
      },
      toggleOutline: () => {
        if (!outlined) return false;
        if (outlineOpen) closeOutline();
        else {
          setOutlineOpen(true);
          setFocusOutline(true);
        }
        return true;
      },
    },
    active,
  );

  useEffect(() => {
    if (!active || !find.open) return;
    // Capture phase, like the commands: Esc closes find wherever the focus is.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closeFind();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active, find.open, closeFind]);

  const editorFocused = useCallback(() => {
    if (!replacePending.current) return;
    replacePending.current = false;
    openFind({ replace: true });
  }, [openFind]);

  // Find in all tabs starts from the text selected in the shown tab (#70).
  useEffect(() => {
    selectedQueries.set(tabId, () => findSeedOf(documentHandle.current?.selection()?.text ?? null));
    return () => void selectedQueries.delete(tabId);
  }, [tabId]);

  // Replace is edit mode's: leaving edit mode closes its row and leaves find open.
  useEffect(() => {
    if (!editing) endReplace();
  }, [editing, endReplace]);

  // Switching views, the rendered HTML arriving, or replace moving find to the source repeats the
  // search in what is now showing.
  const searchedIn = useRef({ view, replace: find.replace });
  useEffect(() => {
    const before = searchedIn.current;
    searchedIn.current = { view, replace: find.replace };
    // Typing in split renders the preview anew: searching again would move the caret to a match (#71).
    if (live && before.view === view && before.replace === find.replace) return;
    if (find.open && find.query) runFind(find.query, find.caseSensitive, find.line);
    // Only a change of view, content or target repeats the search, not typing (that already ran it).
  }, [view, rendered, find.replace]);

  // A match chosen in find in all tabs (ADR-024): the find bar opens with its query, on it. The tree
  // and the table have no find, so their source shows.
  useEffect(() => {
    if (!findRequest || !ready) return;
    if ((json || tabular) && view === 'rendered') setChosenView('source');
    openFindOn(findRequest);
    onFindShown?.();
  }, [findRequest, ready !== null]);

  // In the source view an anchor is the line its heading is on (#175), as a render of the text finds it.
  useEffect(() => {
    if (!pendingAnchor || view !== 'source' || !client || !format) return;
    const text = documentHandle.current?.sourceText();
    if (text === null || text === undefined) return;
    const controller = new AbortController();
    void client
      .markdown(text, { format, signal: controller.signal })
      .then(({ outline }) => {
        if (controller.signal.aborted) return;
        const line = anchorLine(text, outline, pendingAnchor.anchor);
        if (line !== null) documentHandle.current?.goToLine(line);
        onAnchorShown();
      })
      .catch(() => {});
    return () => controller.abort();
  }, [pendingAnchor, view, client, format, onAnchorShown]);

  // An anchor waits until the rendered view has content to scroll to.
  useEffect(() => {
    if (!pendingAnchor || view === 'source' || !rendered) return;
    documentHandle.current?.landOnAnchor(pendingAnchor.anchor);
    onAnchorShown();
  }, [pendingAnchor, view, rendered, onAnchorShown]);

  useEffect(() => {
    onViewState({
      ...(chosenView ? { view: chosenView } : {}),
      ...(follow ? { follow: true as const } : {}),
      ...(ratio !== 0.5 ? { ratio } : {}),
      ...(Object.keys(tableOptions).length > 0 ? { table: tableOptions } : {}),
      ...(compare === 'head' ? { compare } : {}),
    });
  }, [onViewState, chosenView, follow, ratio, tableOptions, compare]);

  // Only the source view shows the file's lines; rendered and reader views wrap to the window.
  const lines = useMemo(() => (ready && view !== 'rendered' ? countLines(ready.text) : null), [ready, view]);
  // An article's prose is counted by the worker as it renders; reader text is all prose.
  const textWords = useMemo(() => (ready && reader ? countWords(ready.text) : null), [ready, reader]);
  const words = article ? render.words : textWords;
  const changesNote = changeMarks.headReason
    ? HEAD_REASONS[changeMarks.headReason]
    : changeCount.mostChanged
      ? `Most of this document changed${compare === 'head' ? ' since last commit' : ''}`
      : changeMarks.tooLarge
        ? 'Too large to mark changes'
        : shownChanges && changeCount.count > 0
          ? `${plural(changeCount.count, 'change', 'changes')}${compare === 'head' ? ' since last commit' : ''}`
          : compare === 'head' && ready && !editing
            ? 'No changes since last commit'
            : null;
  useEffect(() => {
    onStatus({
      state: ready ? 'ready' : content.state,
      format: ready?.format ?? null,
      view: ready ? view : null,
      encoding: ready?.encoding ?? null,
      lines,
      words,
      follow,
      editing,
      vimMode: editing && vim ? vimMode : null,
      dirty,
      changes: changesNote,
      notes: takesNotes ? notes.notes.length : 0,
      ...(compare === 'head' ? { comparing: 'head' as const } : {}),
      tasks: article ? render.tasks : null,
      // The status bar's Table options read these while a table shows (ADR-021).
      table: tabular && view !== 'source' ? { separator: separatorChoice, found: shownTable?.table?.separator ?? null, header } : null,
      options: { rendered: renderable, split: splittable, wrap: view === 'rendered' ? null : wrap, outline: outlined ? outlineOpen : null, followable: views?.follow === true },
    });
  }, [onStatus, content.state, ready, view, lines, words, follow, editing, vim, vimMode, dirty, changesNote, takesNotes, notes.notes.length, compare, render.tasks, tabular, separatorChoice, shownTable?.table, header, renderable, splittable, wrap, outlined, outlineOpen, views?.follow]);

  // Ready content is always shown: no document means the content is a state of its own.
  const menu = (link?: string) =>
    onContextMenu({
      tree: treeModel !== null && view === 'rendered',
      rich: article && view !== 'source',
      note: notable,
      // Main refuses one longer than it follows, which would cost the whole menu.
      ...(link && link.length <= LINK_MAX ? { link } : {}),
    });
  const menuNow = useLatest(menu);
  useEffect(() => {
    if (menuRequest > 0 && documentHandle.current?.takeSpellingClick()) menuNow.current();
  }, [menuRequest, menuNow]);
  // Main asks where first, on the click's own input; the PNG is drawn after, however long it takes.
  const saveDiagram = (format: 'svg' | 'png', data: () => Promise<string | Uint8Array>, name: string) =>
    void (async () => {
      const token = await window.galeo.diagrams.save(format, name);
      if (!token) return;
      const result = await window.galeo.diagrams.write(token, await data());
      onMessage(result === 'saved' ? 'Saved the diagram' : "Couldn't save the diagram");
    })().catch(() => onMessage("Couldn't save the diagram"));
  const copyCode = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => (onMessage('Copied'), true),
      () => (onMessage("Couldn't copy the code"), false),
    );
  if (!ready) return content.state === 'ready' ? null : <DocumentState content={content} onClose={onClose} onFileActions={menu} />;

  return (
    <>
      <DocumentBanners
        ready={ready}
        view={view}
        renderAnyway={renderAnyway}
        tabular={tabular}
        json={json}
        patch={patch}
        disk={disk}
        diskActions={diskActions}
        render={render}
        jsonTree={jsonTree}
        diff={patchDiff}
        csvTable={csvTable}
        shownTable={shownTable?.table ?? null}
        onShowRendered={showRendered}
        onChooseEncoding={onChooseEncoding}
      />
      {loading && <DocumentLoading {...(cancellable ? { onCancel: cancelRender } : {})} />}
      {goTo.open && !find.open && (
        <GoToLineBar
          lines={countLines(ready.text)}
          focusToken={goTo.token}
          onGo={(line) => {
            setGoTo((current) => ({ ...current, open: false }));
            documentHandle.current?.goToLine(line);
            documentHandle.current?.focus();
          }}
          onClose={closeGoTo}
        />
      )}
      {find.open && (
        <FindBar
          key={findSeed?.token ?? 0}
          initial={findSeed ?? undefined}
          result={findResult}
          focusToken={find.token}
          onQuery={runFind}
          onStep={stepFind}
          onClose={closeFind}
          replace={find.replace ? { onReplace: replaceMatch, onReplaceAll: replaceAll, replaced } : undefined}
        />
      )}
      <div className="document-body">
        <DocumentView
          ref={documentHandle}
          changes={shownChanges}
          onChangeMarks={setChangeCount}
          notes={shownNotes}
          onNotedBlock={showsNotes ? showNoteAt : undefined}
          onToggleTask={article ? toggleTask : undefined}
          onMissingLinks={article ? onMissingLinks : undefined}
          rendered={rendered}
          source={{
            text: dirty ? pinnedText : ready.text,
            language: sourceLanguage(ready.format, ready.path),
            // While reading, the editor shows the last text read, so a grown file's text only adds to it (ADR-033).
            ...(!editing && ready.grownFrom !== undefined ? { grownFrom: ready.grownFrom } : {}),
          }}
          editable={editing}
          onEdit={edited}
          onEditorFocused={editorFocused}
          vim={vim}
          spellCheck={spellCheck}
          replacing={find.open && find.replace}
          pendingFind={findSeed}
          pendingLine={pendingLine}
          onPendingFind={setFindResult}
          sourceCursor={sourceCursor}
          view={view}
          splitRatio={ratio}
          onSplitRatio={setRatio}
          onNarrow={setNarrow}
          wrap={wrap}
          follow={follow}
          onFollowEnded={endFollow}
          onLink={(href, { background }) => onLink(href, { background, unsaved: dirty })}
          onLinkShown={onLinkShown}
          onContextMenu={menu}
          onCopyCode={copyCode}
          onResolveImage={onResolveImage}
          scheme={scheme}
          initialPosition={initialPosition}
          onPosition={onPosition}
          onWeight={onWeight}
          onRendering={onRendering}
          zoom={zoom}
          onHeading={showsOutline ? setHeading : undefined}
          onSourceOutline={showsOutline && sourceOutlined ? setSourceEntries : undefined}
          onExpandDiagram={expandDiagram}
          onExpandImage={expandImage}
        />
        {showsOutline && (
          <OutlinePanel entries={outlineEntries} empty={diffEntries ? 'No files' : sourceOutlined ? 'No keys' : 'No headings'} current={heading} onChoose={goToHeading} onClose={closeOutline} autoFocus={focusOutline} />
        )}
        {showsNotes && (
          <NotesPanel
            notes={notes.notes}
            pending={pendingNote}
            onAdd={(words) => {
              if (pendingNote) notes.add(pendingNote, words);
              setPendingNote(null);
              documentHandle.current?.focus();
            }}
            onCancelAdd={() => {
              setPendingNote(null);
              documentHandle.current?.focus();
            }}
            onEdit={notes.edit}
            onRemove={notes.remove}
            onChoose={(note) => {
              if (note.gone) return onMessage('The text of this note is no longer in the file');
              documentHandle.current?.goToLine(note.line);
            }}
            onCopy={copyNotes}
            onClear={() => {
              notes.clear();
              onMessage('Cleared the notes');
            }}
            onClose={closeNotes}
            current={currentNote}
            autoFocus={focusNotes}
          />
        )}
      </div>
      {viewer && <ZoomViewer content={viewer.content} name={viewer.name} onClose={closeViewer} onSave={(format, data) => saveDiagram(format, data, viewer.name)} />}
      {diff !== null && disk === 'disk-changed' && content.state === 'ready' && (
        <DiffDialog
          mine={diff}
          theirs={content.text}
          language={sourceLanguage(content.format, content.path)}
          onKeepMine={() => closeDiff(keepMine)}
          onLoadTheirs={() => closeDiff(loadTheirs)}
          onClose={() => closeDiff()}
        />
      )}
    </>
  );
}
