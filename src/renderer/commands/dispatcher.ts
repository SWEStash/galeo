import { formatKeys } from '../../shared/commands';
import { commandFor, keymap, tabNumberFor, type Command, type Platform } from '../../shared/keymap';

interface CommandContext {
  /** The key was pressed in a text field (End and Alt+arrows edit the text there). */
  typing: boolean;
  /** The tab a "go to tab" key names, 1 to 8. */
  tabNumber: number | null;
}

/** Runs a command; `false` declines it (not applicable now), so the key stays with the page. */
export type CommandHandler = (context: CommandContext) => boolean | void;

const NO_CONTEXT: CommandContext = { typing: false, tabNumber: null };

/**
 * The window's one way to run a command, by key or from the palette: parts of the page register
 * what they do for a command while they can do it.
 */
export class CommandDispatcher {
  private readonly handlers = new Map<Command, CommandHandler[]>();

  constructor(private readonly platform: Platform) {}

  register(command: Command, handler: CommandHandler): () => void {
    const list = this.handlers.get(command) ?? [];
    this.handlers.set(command, [...list, handler]);
    return () => this.handlers.set(command, (this.handlers.get(command) ?? []).filter((each) => each !== handler));
  }

  /** The first key that runs the command, as the reader sees it on this platform; null for none. */
  keyLabel(command: Command): string | null {
    return formatKeys(keymap(this.platform)[command], this.platform)[0] ?? null;
  }

  /** Whether a handler took the command; the latest registered is asked first. */
  run(command: Command, context: CommandContext = NO_CONTEXT): boolean {
    for (const handler of (this.handlers.get(command) ?? []).toReversed()) {
      if (handler(context) !== false) return true;
    }
    return false;
  }

  /** The window's keydown listener (capture phase, so an editor never sees these keys first). */
  readonly onKey = (event: KeyboardEvent): void => {
    const command = commandFor(event, this.platform);
    if (!command || vimTakes(event)) return;
    if (this.run(command, { typing: isTyping(event), tabNumber: tabNumberFor(event, this.platform) })) event.preventDefault();
  };
}

/**
 * Whether the key goes into text: a field, or the source view in edit mode. The editor lives in a
 * document's shadow root, so the key's own target is the first in its path; a read-only view is
 * still content-editable to the browser, but CodeMirror marks it `aria-readonly`.
 */
function isTyping(event: KeyboardEvent): boolean {
  const target = event.composedPath()[0] ?? event.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLElement && target.isContentEditable && target.getAttribute('aria-readonly') !== 'true';
}

/** Vim's modes in which its own Ctrl+R (redo) beats galeo's reload; F5 still reloads. */
const VIM_REDO_MODES = new Set(['normal', 'visual']);

/**
 * Whether Vim keeps the key (#51): Ctrl+R in an editor whose Vim mode allows it. The Vim extension
 * marks its editor with `data-vim-mode`; every other key of galeo's stays galeo's.
 */
function vimTakes(event: KeyboardEvent): boolean {
  if (event.key.toLowerCase() !== 'r' || !event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return false;
  const editor = event.composedPath().find((node): node is HTMLElement => node instanceof HTMLElement && node.dataset['vimMode'] !== undefined);
  return editor !== undefined && VIM_REDO_MODES.has(editor.dataset['vimMode']!);
}
