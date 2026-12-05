import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NOTES_MAX, NOTES_TOO_LARGE, NOTE_TEXT_MAX, type Note } from '../../shared/notes';
import type { NoteTarget } from './note-target';
import { placeNotes, type PlacedNote } from './place';

/** Main's side of notes (ADR-041): the tab's file's notes, kept per profile. */
export interface KeptNotes {
  list(): Promise<Note[]>;
  save(notes: Note[]): Promise<void>;
}

const strip = ({ gone: _gone, ...note }: PlacedNote): Note => note;
const byLine = (a: Note, b: Note) => a.line - b.line || a.at - b.at;

/**
 * A tab's notes (ADR-041): main's kept ones, placed again in each text read (kept, moved, or gone), and
 * kept again on each change, a moved note's new place included. `text` is null before the first read.
 */
export function useNotes({ text, kept, say, now = Date.now }: { text: string | null; kept?: KeptNotes | undefined; say: (message: string) => void; now?: () => number }) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loaded, setLoaded] = useState(kept === undefined);
  const keptRef = useRef(kept);
  keptRef.current = kept;
  const sayRef = useRef(say);
  sayRef.current = say;

  useEffect(() => {
    if (!kept) return;
    let live = true;
    kept.list().then(
      (list) => {
        if (!live) return;
        setNotes(list);
        setLoaded(true);
      },
      () => live && setLoaded(true),
    );
    return () => {
      live = false;
    };
  }, [kept]);

  const commit = useCallback((next: Note[]) => {
    setNotes(next);
    keptRef.current?.save(next).catch((error: unknown) => {
      sayRef.current(String(error).includes(NOTES_TOO_LARGE) ? 'Notes not kept: they are over 1 MB for this file' : "Couldn't keep the notes");
    });
  }, []);

  const placed = useMemo(() => (text === null ? notes.map((note) => ({ ...note, gone: false })) : placeNotes(notes, text)).sort(byLine), [notes, text]);

  // A note that moved with its text keeps its new place, so the next run starts from there.
  useEffect(() => {
    if (!loaded || text === null) return;
    const before = new Map(notes.map((note) => [note.id, note]));
    const moved = placed.some((note) => !note.gone && (before.get(note.id)?.line !== note.line || before.get(note.id)?.end !== note.end));
    if (moved) commit(placed.map(strip));
  }, [placed, notes, loaded, text, commit]);

  const add = useCallback(
    (target: NoteTarget, words: string): boolean => {
      if (notes.length >= NOTES_MAX) {
        sayRef.current(`A file holds at most ${NOTES_MAX} notes`);
        return false;
      }
      const note: Note = { id: crypto.randomUUID(), ...target, text: words.slice(0, NOTE_TEXT_MAX), at: now() };
      commit([...notes, note].sort(byLine));
      return true;
    },
    [notes, commit, now],
  );
  const edit = useCallback((id: string, words: string) => commit(notes.map((note) => (note.id === id ? { ...note, text: words.slice(0, NOTE_TEXT_MAX) } : note))), [notes, commit]);
  const remove = useCallback((id: string) => commit(notes.filter((note) => note.id !== id)), [notes, commit]);
  const clear = useCallback(() => commit([]), [commit]);

  return { notes: placed, add, edit, remove, clear };
}
