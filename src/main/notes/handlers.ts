import type { TabRegistry } from '../../core/tabs/registry';
import { UNKNOWN_DOCUMENT } from '../../shared/documents';
import type { Handlers } from '../ipc/register';
import type { NotesStore } from './notes-store';

type NotesChannels = 'notes.list' | 'notes.save';

/**
 * The reader's notes (ADR-041). Each request names a tab of the sending window; main takes its file from
 * its own registry, never from the page (SR-18). A save over the size cap is refused with NOTES_TOO_LARGE.
 */
export function notesHandlers(deps: {
  records: TabRegistry;
  /** The window's profile's notes; null once the profile stopped. */
  store: (window: number) => Pick<NotesStore, 'read' | 'write'> | null;
}): Pick<Handlers, NotesChannels> {
  const { records, store } = deps;
  const fileOf = (id: string, window: number) => {
    const record = records.get(id, window);
    if (!record || record.kind === 'settings') throw new Error(UNKNOWN_DOCUMENT);
    return record.path;
  };
  return {
    'notes.list': async ([id], event) => {
      const file = fileOf(id, event.sender.id);
      return (await store(event.sender.id)?.read(file)) ?? [];
    },
    'notes.save': async ([id, notes], event) => {
      const file = fileOf(id, event.sender.id);
      await store(event.sender.id)?.write(file, notes);
    },
  };
}
