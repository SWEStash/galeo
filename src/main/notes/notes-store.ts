import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { noteList } from '../../shared/contracts/schemas';
import { NOTES_TOO_LARGE, type Note } from '../../shared/notes';

/** A document's record on disk; past it, refused unread (SR-18). */
const MAX_RECORD_BYTES = 1024 * 1024;
const RECORD = /^[0-9a-f]{64}\.json$/;

interface Record {
  version: 1;
  path: string;
  notes: Note[];
}

const nameOf = (file: string) => `${createHash('sha256').update(file).digest('hex')}.json`;

/**
 * The reader's notes on each file, per profile (ADR-041, SR-18): one JSON file per document in the
 * profile's `notes/` folder, owner-only, named by a hash of the path, written whole. Writes run one at
 * a time and the newest list for a file wins; a write or read that fails costs that file its notes.
 */
export class NotesStore {
  private writing: Promise<void> = Promise.resolve();
  /** Lists waiting for their write, by path: a newer one replaces an older one not yet written. */
  private readonly pending = new Map<string, Note[]>();

  constructor(
    private readonly dir: string,
    private readonly limits = { maxRecordBytes: MAX_RECORD_BYTES },
  ) {}

  /** The notes on `file`: none if there are none, or the record doesn't hold up (then it is deleted). */
  async read(file: string): Promise<Note[]> {
    await this.writing;
    const waiting = this.pending.get(file);
    if (waiting) return waiting;
    const at = path.join(this.dir, nameOf(file));
    try {
      const { size } = await fs.stat(at);
      if (size > this.limits.maxRecordBytes) throw new Error('record too large');
      const record = JSON.parse(await fs.readFile(at, 'utf8')) as Partial<Record> | null;
      if (record?.version !== 1 || record.path !== file) throw new Error('not a record of this file');
      return noteList.parse(record.notes);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') await fs.rm(at, { force: true }).catch(() => {});
      return [];
    }
  }

  /** Keeps `notes` as the notes on `file`; none deletes its record. Throws if they'd be over the size cap. */
  write(file: string, notes: Note[]): Promise<void> {
    if (Buffer.byteLength(JSON.stringify({ version: 1, path: file, notes } satisfies Record)) > this.limits.maxRecordBytes) {
      throw new Error(NOTES_TOO_LARGE);
    }
    const queued = this.pending.has(file);
    this.pending.set(file, notes);
    if (queued) return this.writing;
    this.writing = this.writing.then(() => this.flush(file));
    return this.writing;
  }

  /** Drops the records of every file not in `keep` (closed for good, or another profile's leftovers). */
  sweep(keep: ReadonlySet<string>): Promise<void> {
    const kept = new Set([...keep].map(nameOf));
    this.writing = this.writing.then(async () => {
      for (const name of await this.names()) if (!kept.has(name)) await fs.rm(path.join(this.dir, name), { force: true }).catch(() => {});
    });
    return this.writing;
  }

  /** Settles once every write asked for so far has landed. */
  idle(): Promise<void> {
    return this.writing;
  }

  private async flush(file: string): Promise<void> {
    const notes = this.pending.get(file);
    this.pending.delete(file);
    if (notes === undefined) return;
    const at = path.join(this.dir, nameOf(file));
    try {
      if (notes.length === 0) return void (await fs.rm(at, { force: true }));
      await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
      const record: Record = { version: 1, path: file, notes };
      const temporary = `${at}.${process.pid}.tmp`;
      await fs.writeFile(temporary, JSON.stringify(record), { mode: 0o600 });
      await fs.rename(temporary, at);
    } catch (error) {
      console.warn('galeo: notes not kept for a file', (error as Error).message);
    }
  }

  private async names(): Promise<string[]> {
    const names = await fs.readdir(this.dir).catch(() => [] as string[]);
    return names.filter((name) => RECORD.test(name) || name.endsWith('.tmp'));
  }
}
