import { ACCENTS } from '../../shared/accents';
import { DOCUMENT_MENU_CHOICES, GROUP_MENU_CHOICES, TAB_MENU_CHOICES, type DocumentMenuChoice, type DocumentMenuContext, type GroupMenuChoice, type TabMenuChoice } from '../../shared/contracts/ipc';
import { UNKNOWN_DOCUMENT } from '../../shared/documents';
import type { ResolvedLink } from '../links/classify';
import { canOpenWithDefaultApp } from '../links/open-with';
import type { Clipboard, FileSystem, MenuItem, OsShell } from '../ports';
import type { TabRegistry } from '../tabs/registry';

interface DocumentMenusDeps {
  tabs: TabRegistry;
  fs: FileSystem;
  shell: OsShell;
  clipboard: Clipboard;
  /** Shows a native menu in the window; resolves with the chosen item id, or null. */
  showMenu: (window: number, items: readonly MenuItem[]) => Promise<string | null>;
  /** `process.platform`: which rule decides what goes to the default app (ADR-028). */
  platform: string;
  /** Whether the tab is in edit mode (main's grant, ADR-013). */
  editing: (id: string, window: number) => boolean;
  /** Main's own Ctrl+E on the window's shown tab (ADR-013, ADR-015). */
  edit: (window: number) => void;
  /** The tab the window shows now. */
  shown: (window: number) => string | null;
  /** The misspelt word under the window's last right-click in a spell-checked editor, if recent (#52). */
  spelling: (window: number) => { word: string; suggestions: readonly string[] } | null;
  /** Replaces that word in the window's editor with `text`. */
  respell: (window: number, text: string) => void;
  /** Adds a word to the user's dictionary. */
  learn: (word: string) => void;
  /** Where a link of the tab's document leads; null for a link the document doesn't have. */
  link: (id: string, window: number, href: string) => Promise<ResolvedLink | null>;
}

/** What Copy link copies (#173): a web or mail link as written, a file's absolute path with any anchor; null offers no entry. */
function copiedLink(href: string, target: ResolvedLink | null): string | null {
  if (target?.kind === 'external') return href;
  if (target?.kind === 'file') return target.anchor ? `${target.path}#${target.anchor}` : target.path;
  return null;
}

/** The spelling entries' ids: a suggestion by its place, and Add to dictionary. */
const SUGGESTION = /^spelling-(\d)$/;

/**
 * Menus main builds for a tab (ADR-004). The page only asks for one; main fills it from the path
 * it holds and acts on the choice itself, so the page never names a path or triggers an action.
 */
export class DocumentMenus {
  constructor(private readonly deps: DocumentMenusDeps) {}

  /** The status bar's path: copy it, or reveal the file in the file manager. */
  async path(id: string, window: number): Promise<void> {
    const tab = this.deps.tabs.get(id, window);
    if (!tab) throw new Error(UNKNOWN_DOCUMENT);
    const choice = await this.deps.showMenu(window, [
      { id: 'copy-path', label: 'Copy path' },
      { id: 'reveal', label: 'Reveal in Files' },
    ]);
    this.act(choice, tab.path);
  }

  /**
   * The document's own menu (UX F11): Copy link first on a link, then Back and Forward with history, Find…, Reload, Edit (main's own
   * capability, on the shown tab) or Save while editing, a JSON tree's entries, Add note where the view
   * takes notes (ADR-041), then open it with the
   * default app (only for plain, non-executable files, SR-05), reveal it, or copy its path. Main acts
   * on Edit and the file entries itself, checking the file again when the choice comes back; the
   * other choices go back to the page, which runs their commands.
   */
  async document(id: string, window: number, { tree, rich, note = false, link }: DocumentMenuContext): Promise<DocumentMenuChoice | null> {
    const tab = this.deps.tabs.get(id, window);
    if (!tab) throw new Error(UNKNOWN_DOCUMENT);
    const history = this.deps.tabs.history(id, window);
    const editing = this.deps.editing(id, window);
    // Spell check (#52): the word Chromium found under the right-click, in edit mode only.
    const found = editing ? this.deps.spelling(window) : null;
    const spelling = found?.word ? found : null;
    const copied = link === undefined ? null : copiedLink(link, await this.deps.link(id, window, link));
    const choice = await this.deps.showMenu(window, [
      ...(copied === null ? [] : [{ id: 'copy-link', label: 'Copy link', lineAfter: true }]),
      ...(spelling
        ? [
            ...(spelling.suggestions.length > 0
              ? spelling.suggestions.map((suggestion, index) => ({ id: `spelling-${index}`, label: suggestion }))
              : [{ id: 'no-suggestions', label: 'No suggestions', enabled: false }]),
            { id: 'learn', label: 'Add to dictionary' },
          ]
        : []),
      { id: 'back', label: 'Back', enabled: history.back },
      { id: 'forward', label: 'Forward', enabled: history.forward },
      { id: 'find', label: 'Find…' },
      { id: 'reload', label: 'Reload' },
      editing ? { id: 'save', label: 'Save' } : { id: 'edit', label: 'Edit' },
      ...(tree
        ? [
            { id: 'expand-all', label: 'Expand all' },
            { id: 'collapse-all', label: 'Collapse all' },
            { id: 'copy-json-path', label: 'Copy JSON path' },
          ]
        : []),
      ...(rich
        ? [
            { id: 'copy-rich', label: 'Copy as rich text' },
            { id: 'export-pdf', label: 'Export to PDF…' },
          ]
        : []),
      ...(note ? [{ id: 'add-note', label: 'Add note' }] : []),
      { id: 'open-default', label: 'Open with default app', enabled: await this.openable(tab.path) },
      { id: 'reveal', label: 'Reveal in Files' },
      { id: 'copy-path', label: 'Copy path' },
    ]);
    // The tab may have closed, or the file changed, while the menu was open.
    if (this.deps.tabs.get(id, window)?.path !== tab.path) return null;
    const suggestion = spelling && choice ? SUGGESTION.exec(choice) : null;
    if (suggestion) {
      const text = spelling!.suggestions[Number(suggestion[1])];
      if (text !== undefined) this.deps.respell(window, text);
      return null;
    }
    if (spelling && choice === 'learn') {
      this.deps.learn(spelling.word);
      return null;
    }
    if (choice === 'copy-link') {
      if (copied !== null) this.deps.clipboard.writeText(copied);
      return null;
    }
    if (choice === 'open-default') {
      if (await this.openable(tab.path)) await this.deps.shell.openPath(tab.path);
      return null;
    }
    if (choice === 'edit') {
      if (this.deps.shown(window) === id) this.deps.edit(window);
      return null;
    }
    if (choice === 'copy-path' || choice === 'reveal') {
      this.act(choice, tab.path);
      return null;
    }
    return DOCUMENT_MENU_CHOICES.find((each) => each === choice) ?? null;
  }

  /**
   * A tab's right-click menu (UX F4): main copies the path and reveals the file itself; the other
   * choices go back to the page, which runs the same command as their shortcuts on this tab. Close
   * others closes the window's other unpinned tabs.
   */
  async tab(id: string, window: number, { canReopen }: { canReopen: boolean }): Promise<TabMenuChoice | null> {
    const tab = this.deps.tabs.get(id, window);
    if (!tab) throw new Error(UNKNOWN_DOCUMENT);
    const file = tab.kind !== 'settings';
    const movable = file && this.deps.tabs.list(window).length > 1;
    const others = this.deps.tabs.list(window).some((other) => other.id !== id && !this.deps.tabs.pinned(other.id, window));
    const choice = await this.deps.showMenu(window, [
      { id: 'close', label: 'Close tab' },
      { id: 'close-others', label: 'Close others', enabled: others },
      { id: 'reopen', label: 'Reopen closed tab', enabled: canReopen },
      { id: 'move-new', label: 'Move to new window', enabled: movable },
      { id: 'move-to', label: 'Move to window…', enabled: movable },
      { id: 'copy-path', label: 'Copy path', enabled: file },
      { id: 'reveal', label: 'Reveal in Files', enabled: file },
      { id: 'pin', label: this.deps.tabs.pinned(id, window) ? 'Unpin tab' : 'Pin tab', enabled: file },
      ...this.groupEntries(id, window),
      { id: 'group-by-folder', label: 'Group tabs by folder', enabled: this.anyLoose(window) },
    ]);
    // The tab may have closed while the menu was open.
    const now = this.deps.tabs.get(id, window);
    if (!now) return null;
    if (choice === 'copy-path' || choice === 'reveal') {
      this.act(choice, now.path);
      return null;
    }
    if (this.actOnGroup(choice, id, window)) return null;
    return TAB_MENU_CHOICES.find((each) => each === choice) ?? null;
  }

  /** The tab's group entries alone (Ctrl+Shift+G, ADR-043): main adds and removes; a new group goes back to the page. */
  async groupMenu(id: string, window: number): Promise<'group-new' | null> {
    if (!this.deps.tabs.get(id, window)) throw new Error(UNKNOWN_DOCUMENT);
    const entries = this.groupEntries(id, window);
    if (entries.length === 0) return null;
    const choice = await this.deps.showMenu(window, entries);
    if (!this.deps.tabs.get(id, window) || this.actOnGroup(choice, id, window)) return null;
    return choice === 'group-new' ? choice : null;
  }

  /**
   * A tab group's menu (ADR-043): main recolours and ungroups; collapsing, renaming and closing its tabs
   * go back to the page, which keeps the shown tab in view and asks for the name in place.
   */
  async groupLabelMenu(group: string, window: number): Promise<GroupMenuChoice | null> {
    const snapshot = this.deps.tabs.snapshot(window);
    const found = snapshot.groups?.find((each) => each.id === group);
    if (!found) return null;
    const count = snapshot.tabs.filter((tab) => tab.group === group).length;
    const choice = await this.deps.showMenu(window, [
      found.collapsed ? { id: 'expand', label: 'Expand' } : { id: 'collapse', label: 'Collapse' },
      { id: 'rename', label: 'Rename…' },
      { id: 'colour', label: 'Colour', submenu: ACCENTS.map((accent) => ({ id: `colour:${accent.name}`, label: accent.name, checked: accent.name === found.color })) },
      { id: 'ungroup', label: 'Ungroup' },
      { id: 'group-by-folder', label: 'Group tabs by folder', enabled: this.anyLoose(window) },
      { id: 'close-tabs', label: count === 1 ? 'Close 1 tab' : `Close ${count} tabs` },
    ]);
    if (choice?.startsWith('colour:')) {
      this.deps.tabs.recolorGroup(window, group, choice.slice('colour:'.length));
      return null;
    }
    if (choice === 'ungroup') {
      this.deps.tabs.ungroup(window, group);
      return null;
    }
    return GROUP_MENU_CHOICES.find((each) => each === choice) ?? null;
  }

  /** Add to new group, Add to group ▸ the window's other groups, and Remove from its own: never for a pinned or settings tab. */
  private groupEntries(id: string, window: number): MenuItem[] {
    const snapshot = this.deps.tabs.snapshot(window);
    const tab = snapshot.tabs.find((each) => each.id === id);
    if (!tab || tab.pinned || tab.kind === 'settings') return [];
    const groups = snapshot.groups ?? [];
    const others = groups.filter((group) => group.id !== tab.group);
    const own = groups.find((group) => group.id === tab.group);
    return [
      { id: 'group-new', label: 'Add to new group' },
      ...(others.length > 0 ? [{ id: 'group-add', label: 'Add to group', submenu: others.map((group) => ({ id: `group-add:${group.id}`, label: group.name })) }] : []),
      ...(own ? [{ id: 'group-remove', label: `Remove from ${own.name}` }] : []),
    ];
  }

  /** Whether the window has a tab *Group tabs by folder* could group: a file tab neither pinned nor grouped. */
  private anyLoose(window: number): boolean {
    return this.deps.tabs.snapshot(window).tabs.some((tab) => !tab.group && !tab.pinned && tab.kind !== 'settings');
  }

  /** Adds or removes as chosen; false for any other choice. */
  private actOnGroup(choice: string | null, id: string, window: number): boolean {
    if (choice?.startsWith('group-add:')) {
      this.deps.tabs.addToGroup(id, window, choice.slice('group-add:'.length));
      return true;
    }
    if (choice === 'group-remove') {
      this.deps.tabs.removeFromGroup(id, window);
      return true;
    }
    return false;
  }

  private act(choice: string | null, path: string): void {
    if (choice === 'copy-path') this.deps.clipboard.writeText(path);
    else if (choice === 'reveal') this.deps.shell.revealInFileManager(path);
  }

  private async openable(path: string): Promise<boolean> {
    try {
      const stat = await this.deps.fs.stat(path);
      return canOpenWithDefaultApp({ path, target: await this.deps.fs.realpath(path), kind: stat.kind, executable: stat.executable }, this.deps.platform);
    } catch {
      return false;
    }
  }
}
