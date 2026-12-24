import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { Prec, StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view';

/** A link's target in Markdown source: where it is, and its href as main finds it in the document. */
interface SourceLink {
  from: number;
  to: number;
  href: string;
}

/** How long finding a link may spend parsing up to it in a large file. */
const PARSE_BUDGET_MS = 50;
/** A bare URL is looked for this far to either side: a file can be one enormous line. */
const BARE_REACH = 2048;

/** Where a URL is only text. */
const NOT_LINKED = new Set(['InlineCode', 'FencedCode', 'CodeBlock', 'HTMLBlock', 'HTMLTag', 'Comment', 'CommentBlock', 'ProcessingInstruction', 'ProcessingInstructionBlock']);

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Percent-encodes what a URL can't hold, as the Markdown parser does; what is encoded stays. */
const encodeUrl = (url: string) =>
  url.toWellFormed().replace(/%[0-9a-z]{2}|[^!#$&-;=?-Z_a-z~]/giu, (part) => (part.length === 3 && part.startsWith('%') ? part : encodeURIComponent(part)));

/** A written destination without its Markdown escapes and the entities URLs use. */
const unescape = (text: string) =>
  text.replace(/\\([!-/:-@[-`{-~])|&([a-z]+);/g, (whole, escaped?: string, entity?: string) => escaped ?? ENTITIES[entity!] ?? whole);

/** Without the punctuation that ends a sentence, or a bracket opened before the URL, as GitHub reads one. */
function trimBare(url: string): string {
  for (;;) {
    const shorter = url.replace(/(?:[?!.,:*_~'"]+|&[a-z0-9]+;)$/i, '');
    const unbalanced = shorter.endsWith(')') && shorter.split(')').length > shorter.split('(').length;
    const next = unbalanced ? shorter.slice(0, -1) : shorter;
    if (next === url) return url;
    url = next;
  }
}

/** A URL written as plain text that the character at `position` is in. */
function bareLinkAt(state: EditorState, position: number): SourceLink | null {
  const line = state.doc.lineAt(position);
  const start = Math.max(line.from, position - BARE_REACH);
  const text = state.sliceDoc(start, Math.min(line.to, position + BARE_REACH));
  for (const match of text.matchAll(/(?<=^|[\s*_~(])(?:https?:\/\/|www\.)[^\s<]+/gi)) {
    const url = trimBare(match[0]);
    const from = start + match.index;
    if (position < from) return null;
    if (position < from + url.length) return { from, to: from + url.length, href: encodeUrl(/^www\./i.test(url) ? `http://${url}` : url) };
  }
  return null;
}

/**
 * The link whose target the character at `position` belongs to: a `(url)` or a definition's, an autolink,
 * or a bare URL. Null on its text, in code and HTML, and on an image's source.
 */
export function linkAt(state: EditorState, position: number): SourceLink | null {
  if (position >= state.doc.length) return null;
  const tree = ensureSyntaxTree(state, position + 1, PARSE_BUDGET_MS) ?? syntaxTree(state);
  for (let node: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(position, 1); node; node = node.parent) {
    if (NOT_LINKED.has(node.name)) return null;
    if (node.name === 'URL') {
      if (node.parent?.name === 'Image') return null;
      const written = state.sliceDoc(node.from, node.to);
      if (node.parent?.name === 'Autolink') return { from: node.from, to: node.to, href: encodeUrl(/^[a-z][a-z\d+.-]*:/i.test(written) ? written : `mailto:${written}`) };
      const angled = written.startsWith('<') && written.endsWith('>');
      return { from: node.from, to: node.to, href: encodeUrl(unescape(angled ? written.slice(1, -1) : written)) };
    }
    // The text of a link leads where its target says, not where the text looks like.
    if ((node.name === 'Link' || node.name === 'Image') && (node.getChild('URL') || node.getChild('LinkLabel'))) return null;
  }
  return bareLinkAt(state, position);
}

const showLink = StateEffect.define<SourceLink | null>();
const hoverMark = Decoration.mark({ class: 'cm-followable' });
const hovered = StateField.define({
  create: () => Decoration.none,
  update(shown, transaction) {
    for (const effect of transaction.effects) if (effect.is(showLink)) return effect.value ? Decoration.set(hoverMark.range(effect.value.from, effect.value.to)) : Decoration.none;
    return transaction.docChanged ? Decoration.none : shown;
  },
  provide: (field) => EditorView.decorations.from(field),
});

interface Pointer {
  clientX: number;
  clientY: number;
}

/** The link whose target is under the pointer itself, not merely nearest to it. */
function linkUnder(view: EditorView, { clientX: x, clientY: y }: Pointer): SourceLink | null {
  const near = view.posAndSideAtCoords({ x, y });
  if (!near) return null;
  const position = near.assoc < 0 ? near.pos - 1 : near.pos;
  const box = position < 0 ? null : view.coordsForChar(position);
  if (!box || x < box.left || x > box.right || y < box.top || y > box.bottom) return null;
  return linkAt(view.state, position);
}

/**
 * Following links from Markdown source (#175): Ctrl+click (Cmd on macOS) on a link's target follows it,
 * and with the key held a target under the pointer is underlined and reported. A click anywhere else is
 * the editor's, which adds a cursor in edit mode.
 */
export function sourceLinks({ follow, show }: { follow: (href: string) => void; show: (href: string | null) => void }): Extension {
  const plugin = ViewPlugin.fromClass(
    class {
      private pointer: Pointer | null = null;
      private pressed: string | null = null;
      private shown: string | null = null;
      private readonly page: Document;
      private readonly mac: boolean;

      constructor(private readonly view: EditorView) {
        this.page = view.dom.ownerDocument;
        this.mac = this.page.documentElement.dataset['platform'] === 'darwin';
        this.page.addEventListener('keydown', this.onKey, true);
        this.page.addEventListener('keyup', this.onKey, true);
        this.page.defaultView?.addEventListener('blur', this.leave);
      }

      private holds(event: MouseEvent | KeyboardEvent): boolean {
        const [key, other] = this.mac ? [event.metaKey, event.ctrlKey] : [event.ctrlKey, event.metaKey];
        return key && !other && !event.shiftKey && !event.altKey;
      }

      /** Pressing or letting go of the key counts where the pointer already is. */
      private readonly onKey = (event: KeyboardEvent) => {
        if (event.key === (this.mac ? 'Meta' : 'Control') || this.shown !== null) this.hover(this.holds(event));
      };

      private hover(held: boolean): void {
        const link = held && this.pointer ? linkUnder(this.view, this.pointer) : null;
        const key = link ? `${link.from}:${link.href}` : null;
        if (key === this.shown) return;
        this.shown = key;
        this.view.dispatch({ effects: showLink.of(link) });
        show(link?.href ?? null);
      }

      move(event: MouseEvent): void {
        this.pointer = { clientX: event.clientX, clientY: event.clientY };
        this.hover(this.holds(event));
      }

      readonly leave = (): void => {
        this.pointer = null;
        this.hover(false);
      };

      press(event: MouseEvent): boolean {
        this.pressed = event.button === 0 && this.holds(event) ? (linkUnder(this.view, event)?.href ?? null) : null;
        return this.pressed !== null;
      }

      click(event: MouseEvent): boolean {
        const { pressed } = this;
        this.pressed = null;
        if (pressed === null || linkUnder(this.view, event)?.href !== pressed) return false;
        follow(pressed);
        return true;
      }

      destroy(): void {
        this.page.removeEventListener('keydown', this.onKey, true);
        this.page.removeEventListener('keyup', this.onKey, true);
        this.page.defaultView?.removeEventListener('blur', this.leave);
        if (this.shown !== null) show(null);
      }
    },
    {
      eventHandlers: {
        mousemove(event) {
          this.move(event);
        },
        mouseleave() {
          this.leave();
        },
        // Handled, it never reaches the editor's own mouse selection, which would add a cursor.
        mousedown(event) {
          return this.press(event);
        },
        click(event) {
          return this.click(event);
        },
      },
    },
  );
  return [hovered, Prec.highest(plugin)];
}
