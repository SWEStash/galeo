import { decodeText, type Decode } from '../../core/text/decode';
import type { TabRegistry } from '../../core/tabs/registry';
import { UNKNOWN_DOCUMENT, type HeadText } from '../../shared/documents';
import type { HeadBytes } from '../adapters/git-head';
import type { Handlers } from '../ipc/register';
import { limitHead } from './head-limit';
import type { SeenStore } from './seen-store';

type MarksChannels = 'marks.seen' | 'marks.lastSeen' | 'marks.head';

/**
 * Change marks across restarts and against the last commit (ADR-040). Each request names a tab of the
 * sending window; main takes its file from its own registry, never from the page (SR-18, SR-19).
 */
export function marksHandlers(deps: {
  records: TabRegistry;
  /** The window's profile's store of last-seen texts; null once the profile stopped. */
  store: (window: number) => Pick<SeenStore, 'read' | 'write'> | null;
  head: (file: string) => Promise<HeadBytes>;
  decode: Decode;
  /** A new last-seen text of the file was kept: the watch panel's changed state follows (ADR-042). */
  onSeen?: (file: string) => void;
}): Pick<Handlers, MarksChannels> {
  const { records, store, decode, onSeen } = deps;
  const head = limitHead(deps.head);
  const fileOf = (id: string, window: number) => {
    const record = records.get(id, window);
    if (!record || record.kind === 'settings') throw new Error(UNKNOWN_DOCUMENT);
    return record.path;
  };
  return {
    'marks.seen': ([id, text], event) => {
      const file = fileOf(id, event.sender.id);
      void store(event.sender.id)
        ?.write(file, text)
        .then(() => onSeen?.(file));
    },
    'marks.lastSeen': async ([id], event) => {
      const file = fileOf(id, event.sender.id);
      return (await store(event.sender.id)?.read(file)) ?? null;
    },
    'marks.head': async ([id], event): Promise<HeadText> => {
      const window = event.sender.id;
      const found = await head(window, id, fileOf(id, window));
      if (found.kind === 'none') return found;
      // Decoded as the tab reads its file: its chosen encoding, or the same detection.
      const decoded = decodeText(found.bytes, decode, records.encoding(id, window) ?? undefined);
      return decoded.kind === 'text' ? { kind: 'text', text: decoded.text } : { kind: 'none', reason: 'failed' };
    },
  };
}
