import type { EditGrants } from '../../core/documents/edit-grants';
import type { PdfExports } from '../../core/documents/pdf-export';
import type { TabSearches } from '../../core/documents/find-all';
import type { CloseAnswer } from '../../core/documents/unsaved';
import type { ReadIdentities } from '../../core/documents/identities';
import type { DocumentLinks } from '../../core/documents/links';
import type { DocumentMenus } from '../../core/documents/menus';
import { detectFormat, FORMATS } from '../../core/formats/registry';
import { readDocument } from '../../core/documents/read';
import { saveDocument } from '../../core/documents/save';
import { toggleTaskBox } from '../../core/documents/task-boxes';
import type { TabRegistry } from '../../core/tabs/registry';
import type { FileSystem } from '../../core/ports';
import type { Decode, WhatwgEncoding } from '../../core/text/decode';
import type { Hash } from '../../core/documents/read';
import type { ChainedHash } from '../../core/documents/incremental';
import { UNKNOWN_DOCUMENT, type ReadReply } from '../../shared/documents';
import { fileName } from '../../shared/paths';
import { workerFormat, type FormatId } from '../../shared/formats';
import type { Handlers } from '../ipc/register';

type DocumentChannels =
  | 'documents.read'
  | 'documents.setEncoding'
  | 'documents.followLink'
  | 'documents.linkTarget'
  | 'documents.back'
  | 'documents.forward'
  | 'documents.resolveImage'
  | 'documents.toggleTask'
  | 'documents.missingLinks'
  | 'documents.save'
  | 'documents.dirty'
  | 'documents.leaveEdit'
  | 'documents.paste'
  | 'documents.closeAnswer'
  | 'documents.keep'
  | 'documents.recover'
  | 'documents.findAll'
  | 'documents.pathMenu'
  | 'documents.contextMenu'
  | 'documents.exportPdf'
  | 'documents.printPdf';

/**
 * The document channels. Every request names a document by id and is scoped to the sending
 * window; reads go through main's records, links through main's own check (SR-04, SR-12).
 */
export function documentHandlers(deps: {
  records: TabRegistry;
  links: DocumentLinks;
  reads: ReadIdentities;
  fs: FileSystem;
  decode: Decode;
  hash: Hash;
  /** A hash that can go on from where it stopped, and an exact compare of a file's start (ADR-033). */
  chain: (bytes: Uint8Array) => ChainedHash;
  samePrefix: (prefix: Uint8Array, bytes: Uint8Array) => boolean;
  /** The tabs main put in edit mode (ADR-013). */
  grants: EditGrants;
  /** The window's real input: a save spends one (ADR-004). */
  input: { spend(window: number): boolean; received(window: number): void };
  /** Closes and quits waiting on the reader's word about unsaved changes. */
  unsaved: { answer(window: number, answer: CloseAnswer): void };
  /** A file was read (the profile's recent files keep it). */
  opened: (path: string, window: number) => void;
  /** Find in all tabs (ADR-024). */
  searches: TabSearches;
  /** A document's native menus, built and shown by main (ADR-004). */
  menus: Pick<DocumentMenus, 'path' | 'document'>;
  /** Export to PDF (#56). */
  pdf: Pick<PdfExports, 'choose' | 'print'>;
  /** Pastes the system clipboard into the window's focused editor, as Ctrl+V does (#51). */
  paste: (window: number) => void;
}): Pick<Handlers, DocumentChannels> {
  const { records, links, reads, fs, decode, hash, chain, samePrefix, grants, input, unsaved, opened, searches, menus, pdf, paste } = deps;
  /** The id names a document of the sender's, not its Settings tab. */
  const assertDocument = (id: string, window: number) => {
    if (records.get(id, window)?.kind === 'settings') throw new Error('not a document');
  };
  // The file each tab last counted as opened: re-reads of it (a wake, a changed file) aren't opens.
  const counted = new Map<string, string>();
  // Concurrent requests alike share a single read, so repeated requests can't multiply it.
  const reading = new Map<string, Promise<ReadReply>>();
  // Each tab's last read of a file, running or waiting: the next waits for it, so they never overlap (ADR-033).
  const lastRead = new Map<string, Promise<unknown>>();

  /** Keeps a document's text for its links, the only ones the page may follow; logs, data and texts too large to render have none. */
  const keepLinks = (id: string, window: number, path: string, { format, text, size }: { format: FormatId; text: string; size: number }) => {
    const article = workerFormat(format);
    if (article && size <= (FORMATS[format].renderMaxBytes ?? Infinity)) links.remember(id, window, path, text, article);
    else links.forget(id);
  };

  const read = async (id: string, window: number, path: string, encoding: WhatwgEncoding | null, held: string | null): Promise<ReadReply> => {
    // The identity is taken first: a change during the read then shows as a change afterwards.
    await reads.remember(id, path);
    const source = `${path}\0${encoding ?? ''}`;
    const content = await readDocument(path, {
      fs,
      decode,
      hash,
      encoding: encoding ?? undefined,
      shaped: (shape) => reads.saw(id, path, shape),
      // Articles always read in full: main keeps their links from the whole text it read (SR-04).
      ...(workerFormat(detectFormat(path))
        ? {}
        : { incremental: { copy: reads.sentCopy(id, source), held, chain, samePrefix, keep: (copy) => reads.sent(id, source, copy) } }),
    });
    if ((content.state === 'ready' || content.state === 'empty') && counted.get(id) !== path) {
      counted.set(id, path);
      opened(path, window);
    }
    // Only the file's text, as main read or saved it, defines which links the page may follow.
    if (content.state === 'ready') keepLinks(id, window, path, content);
    else links.forget(id);
    return content;
  };

  return {
    'documents.read': ([id, held], event) => {
      const record = records.get(id, event.sender.id);
      if (!record) throw new Error(UNKNOWN_DOCUMENT);
      if (record.kind === 'settings') throw new Error('not a document');
      const encoding = records.encoding(id, event.sender.id);
      const key = `${id}\0${record.path}\0${encoding ?? ''}\0${held ?? ''}`;
      let pending = reading.get(key);
      if (!pending) {
        const file = `${id}\0${record.path}`;
        const before = lastRead.get(file) ?? Promise.resolve();
        pending = before.then(() => read(id, event.sender.id, record.path, encoding, held)).finally(() => reading.delete(key));
        reading.set(key, pending);
        const settled = pending.catch(() => undefined).finally(() => lastRead.get(file) === settled && lastRead.delete(file));
        lastRead.set(file, settled);
      }
      return pending;
    },
    'documents.setEncoding': ([id, encoding], event) => {
      if (!records.setEncoding(id, event.sender.id, encoding)) throw new Error(UNKNOWN_DOCUMENT);
    },
    'documents.followLink': ([id, href, target], event) => links.follow(id, event.sender.id, href, target),
    'documents.linkTarget': ([id, href], event) => links.shownTarget(id, event.sender.id, href),
    'documents.back': ([id], event) => links.back(id, event.sender.id),
    'documents.forward': ([id], event) => links.forward(id, event.sender.id),
    'documents.resolveImage': ([id, src], event) => links.resolveImage(id, event.sender.id, src),
    'documents.missingLinks': ([id], event) => links.missingLinks(id, event.sender.id),
    'documents.save': async ([id, text, base], event) => {
      const window = event.sender.id;
      const record = records.get(id, window);
      if (!record || record.kind === 'settings') throw new Error(UNKNOWN_DOCUMENT);
      if (!grants.allows(id, window, record.path)) return { kind: 'refused', reason: 'not-editable' };
      if (!input.spend(window)) return { kind: 'refused', reason: 'no-input' };
      // The tab may move to another file while this one is written.
      const { path } = record;
      const result = await saveDocument(
        { fs, decode, hash },
        { path, text, base, encoding: records.encoding(id, window) ?? undefined, shape: reads.shapeOf(id, path) },
      );
      // The file's new identity, before the watcher reports the write: our own save isn't a change on disk.
      if (result.kind === 'saved') {
        await reads.remember(id, path);
        // The file's links are now the saved text's: the page doesn't read its own save back.
        keepLinks(id, window, path, { format: detectFormat(path), text, size: Buffer.byteLength(text) });
      }
      return result;
    },
    // Ticking a task box while reading (ADR-031): the reader's input, a line main's own parse shows
    // as a task item, the file still as read; then saved as a save is. In edit mode the editor ticks.
    'documents.toggleTask': async ([id, line, base], event) => {
      const window = event.sender.id;
      const record = records.get(id, window);
      if (!record) throw new Error(UNKNOWN_DOCUMENT);
      if (record.kind === 'settings') throw new Error('not a document');
      if (grants.allows(id, window, record.path)) return { kind: 'refused', reason: 'editing' };
      const format = workerFormat(detectFormat(record.path));
      if (!format) return { kind: 'refused', reason: 'not-a-task' };
      if (!input.spend(window)) return { kind: 'refused', reason: 'no-input' };
      const result = await toggleTaskBox(
        { fs, decode, hash, references: (text, of) => links.extractFrom(text, of) },
        { path: record.path, line, base, encoding: records.encoding(id, window) ?? undefined, format },
      );
      if (result.kind === 'saved') await reads.remember(id, record.path);
      return result;
    },
    'documents.dirty': ([id, dirty], event) => grants.setDirty(id, event.sender.id, dirty),
    'documents.leaveEdit': ([id], event) => grants.revoke(id, event.sender.id),
    'documents.paste': ([id], event) => {
      const window = event.sender.id;
      if (!grants.granted(id, window) || !input.spend(window)) return false;
      paste(window);
      return true;
    },
    'documents.closeAnswer': ([answer], event) => unsaved.answer(event.sender.id, answer),
    'documents.keep': ([id, text, base], event) => grants.keep(id, event.sender.id, text, base),
    'documents.recover': ([id], event) => ({ edit: grants.granted(id, event.sender.id), kept: grants.kept(id, event.sender.id) }),
    'documents.findAll': ([query, options], event) => searches.search(event.sender.id, query, options),
    'documents.pathMenu': ([id], event) => {
      assertDocument(id, event.sender.id);
      return menus.path(id, event.sender.id);
    },
    'documents.exportPdf': ([id], event) => {
      assertDocument(id, event.sender.id);
      const record = records.get(id, event.sender.id);
      if (!record) throw new Error(UNKNOWN_DOCUMENT);
      return pdf.choose(event.sender.id, fileName(record.path));
    },
    'documents.printPdf': ([token], event) => pdf.print(event.sender.id, token),
    // A choice in the native menu is the reader's own input (as the tab menu's): Save, which the page
    // runs next, spends it as Ctrl+S does.
    'documents.contextMenu': async ([id, context], event) => {
      assertDocument(id, event.sender.id);
      const choice = await menus.document(id, event.sender.id, context);
      if (choice) input.received(event.sender.id);
      return choice;
    },
  };
}
