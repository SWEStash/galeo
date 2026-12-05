import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../ui/icons';
import type { NoteTarget } from './note-target';
import type { PlacedNote } from './place';

interface NotesPanelProps {
  /** The tab's notes, in document order. */
  notes: readonly PlacedNote[];
  /** A note being added: what it is about; its field takes the focus. */
  pending: NoteTarget | null;
  onAdd: (text: string) => void;
  onCancelAdd: () => void;
  onEdit: (id: string, text: string) => void;
  onRemove: (id: string) => void;
  /** Goes to the note's block. */
  onChoose: (note: PlacedNote) => void;
  onCopy: () => void;
  onClear: () => void;
  onClose: () => void;
  /** The note of the block the reader clicked: marked, and scrolled into view. */
  current?: string | null;
  /** Take the focus (the reader opened the panel), on the first note. */
  autoFocus?: boolean;
}

/** The start of a quote, for a row: the whole one is in the copy. */
const QUOTE_SHOWN = 80;
const shortQuote = (quote: string) => {
  const line = quote.replace(/\s+/g, ' ').trim();
  return line.length > QUOTE_SHOWN ? `${line.slice(0, QUOTE_SHOWN - 1)}…` : line;
};
const lineWords = (note: { line: number; end: number }) => (note.end > note.line ? `lines ${note.line}–${note.end}` : `line ${note.line}`);
const GONE = 'Text no longer in the file';

/** A note's field: Enter saves (if there are words), Shift+Enter adds a line, Esc cancels. */
function NoteField({ label, initial, onSave, onCancel }: { label: string; initial: string; onSave: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(initial);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    field.current?.focus();
    field.current?.setSelectionRange(initial.length, initial.length);
    // On mounting only: the field takes the focus once.
  }, []);
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (text.trim()) onSave(text.trim());
    }
  };
  return (
    <textarea
      ref={field}
      className="note-field"
      aria-label={label}
      aria-description="Enter saves, Shift+Enter adds a line, Esc cancels"
      rows={3}
      maxLength={10_000}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onKeyDown={onKeyDown}
    />
  );
}

/**
 * The notes panel (ADR-041, UX F23): the tab's notes in document order, each with its line, the start of
 * its quote and the words. ↑/↓ move between notes, Enter goes to a note's block, E edits it and Delete
 * removes it; Esc or × closes the panel. *Copy notes* and *Clear notes* sit at the top.
 */
export function NotesPanel({ notes, pending, onAdd, onCancelAdd, onEdit, onRemove, onChoose, onCopy, onClear, onClose, current = null, autoFocus = false }: NotesPanelProps) {
  const panel = useRef<HTMLElement>(null);
  const [editing, setEditing] = useState<string | null>(null);
  // Clearing every note asks twice: the second press within the panel clears them.
  const [confirmClear, setConfirmClear] = useState(false);

  const items = () => [...(panel.current?.querySelectorAll<HTMLElement>('.note-item') ?? [])];
  const focusItem = (index: number) => {
    const all = items();
    all[Math.max(0, Math.min(index, all.length - 1))]?.focus();
  };

  useEffect(() => {
    if (autoFocus && !pending) focusItem(0);
    // Only when asked.
  }, [autoFocus]);
  useEffect(() => {
    panel.current?.querySelector('.note-item[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [current]);

  const onPanelKey = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    onClose();
  };

  const onItemKey = (event: KeyboardEvent<HTMLElement>, note: PlacedNote, index: number) => {
    if (event.target !== event.currentTarget) return;
    const keys: Record<string, () => void> = {
      ArrowDown: () => focusItem(index + 1),
      ArrowUp: () => focusItem(index - 1),
      Home: () => focusItem(0),
      End: () => focusItem(notes.length - 1),
      Enter: () => onChoose(note),
      e: () => setEditing(note.id),
      E: () => setEditing(note.id),
      Delete: () => {
        onRemove(note.id);
        // The next note takes the focus once the list has redrawn.
        requestAnimationFrame(() => focusItem(index));
      },
    };
    const run = keys[event.key];
    if (!run || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    run();
  };

  const count = notes.length === 1 ? '1 note' : `${notes.length} notes`;
  return (
    <aside ref={panel} className="notes-panel" aria-label="Notes" data-testid="notes-panel" onKeyDown={onPanelKey}>
      <header className="outline-header">
        <h2 className="outline-title">Notes</h2>
        <button type="button" className="panel-close" aria-label="Close notes (Ctrl+Shift+N)" title="Close (Ctrl+Shift+N)" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <div className="notes-actions">
        <button type="button" className="notes-action" disabled={notes.length === 0} onClick={onCopy}>
          Copy notes
        </button>
        <button
          type="button"
          className="notes-action"
          disabled={notes.length === 0}
          onClick={() => {
            if (!confirmClear) return setConfirmClear(true);
            setConfirmClear(false);
            onClear();
          }}
          onBlur={() => setConfirmClear(false)}
        >
          {confirmClear ? `Clear ${count}?` : 'Clear notes'}
        </button>
      </div>
      {pending && (
        <div className="note-new">
          <p className="note-where">New note on {lineWords(pending)}</p>
          <blockquote className="note-quote">{shortQuote(pending.quote)}</blockquote>
          <NoteField label={`New note on ${lineWords(pending)}`} initial="" onSave={onAdd} onCancel={onCancelAdd} />
        </div>
      )}
      {notes.length > 0 ? (
        <ul className="notes-list" aria-label={count}>
          {notes.map((note, index) => (
            <li
              key={note.id}
              className="note-item"
              data-gone={note.gone || undefined}
              aria-current={note.id === current || undefined}
              tabIndex={index === 0 ? 0 : -1}
              aria-label={`Note on ${lineWords(note)}: ${note.text}${note.gone ? ` (${GONE.toLowerCase()})` : ''}`}
              onKeyDown={(event) => onItemKey(event, note, index)}
              onClick={(event) => {
                if ((event.target as Element).closest('button, textarea')) return;
                onChoose(note);
              }}
            >
              <span className="note-where">{note.gone ? `${lineWords(note)} · ${GONE}` : lineWords(note)}</span>
              <span className="note-quote">{shortQuote(note.quote)}</span>
              {editing === note.id ? (
                <NoteField
                  label={`Note on ${lineWords(note)}`}
                  initial={note.text}
                  onSave={(text) => {
                    onEdit(note.id, text);
                    setEditing(null);
                    requestAnimationFrame(() => focusItem(index));
                  }}
                  onCancel={() => {
                    setEditing(null);
                    focusItem(index);
                  }}
                />
              ) : (
                <span className="note-text">{note.text}</span>
              )}
              <span className="note-buttons">
                <button type="button" tabIndex={-1} onClick={() => setEditing(note.id)}>
                  Edit
                </button>
                <button type="button" tabIndex={-1} onClick={() => onRemove(note.id)}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        !pending && <p className="outline-empty">No notes. Select text or click a block, then Add note (Alt+N).</p>
      )}
    </aside>
  );
}
