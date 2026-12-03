import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';

/** A document over this many characters is not kept, as it gets no change marks (ADR-030, ADR-040). */
const MAX_DOC_CHARS = 2_000_000;
/** A profile's records together, on disk; past it, the ones seen longest ago go first (SR-18). */
const MAX_TOTAL_BYTES = 64 * 1024 * 1024;
/** A record bigger than any galeo writes is refused unread; inflating stops past this. */
const MAX_RECORD_BYTES = 8 * 1024 * 1024;
const MAX_INFLATED_BYTES = 16 * 1024 * 1024;
const RECORD = /^[0-9a-f]{64}\.json\.gz$/;

const zip = promisify(gzip);
const unzip = promisify(gunzip);

interface Record {
  version: 1;
  path: string;
  seenAt: number;
  text: string;
}

const nameOf = (file: string) => `${createHash('sha256').update(file).digest('hex')}.json.gz`;

/**
 * The text the reader last saw of each file, per profile (ADR-040, SR-18): one gzip file per document
 * in the profile's `seen/` folder, owner-only, named by a hash of the path. Writes run one at a time and
 * the newest text for a file wins; a write or read that fails only costs that file its marks.
 */
export class SeenStore {
  private writing: Promise<void> = Promise.resolve();
  /** Texts waiting for their write, by path: a newer one replaces an older one not yet written. */
  private readonly pending = new Map<string, string>();

  constructor(
    private readonly dir: string,
    private readonly limits = { maxDocChars: MAX_DOC_CHARS, maxTotalBytes: MAX_TOTAL_BYTES },
    private readonly now: () => number = Date.now,
  ) {}

  /** What the reader last saw of `file`, or null: never seen, too large, or a record that doesn't hold up (then deleted). */
  async read(file: string): Promise<string | null> {
    await this.writing;
    if (this.pending.has(file)) return this.pending.get(file) ?? null;
    const at = path.join(this.dir, nameOf(file));
    try {
      const { size } = await fs.stat(at);
      if (size > MAX_RECORD_BYTES) throw new Error('record too large');
      const bytes = await unzip(await fs.readFile(at), { maxOutputLength: MAX_INFLATED_BYTES });
      const record = JSON.parse(bytes.toString('utf8')) as Partial<Record> | null;
      if (record?.version !== 1 || record.path !== file || typeof record.text !== 'string' || record.text.length > this.limits.maxDocChars) {
        throw new Error('not a record of this file');
      }
      return record.text;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') await fs.rm(at, { force: true }).catch(() => {});
      return null;
    }
  }

  /** Keeps `text` as what the reader saw of `file`; a document over the cap drops its record instead. */
  write(file: string, text: string): Promise<void> {
    const queued = this.pending.has(file);
    this.pending.set(file, text);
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
    const text = this.pending.get(file);
    this.pending.delete(file);
    if (text === undefined) return;
    const at = path.join(this.dir, nameOf(file));
    try {
      if (text.length > this.limits.maxDocChars) return void (await fs.rm(at, { force: true }));
      await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
      const record: Record = { version: 1, path: file, seenAt: this.now(), text };
      const temporary = `${at}.${process.pid}.tmp`;
      await fs.writeFile(temporary, await zip(JSON.stringify(record)), { mode: 0o600 });
      await fs.rename(temporary, at);
      await this.cap();
    } catch (error) {
      console.warn('galeo: change marks not kept for a file', (error as Error).message);
    }
  }

  /** Holds the records under the total cap, dropping the ones written longest ago. */
  private async cap(): Promise<void> {
    const records = await Promise.all(
      (await this.names()).map(async (name) => {
        const at = path.join(this.dir, name);
        const stat = await fs.stat(at).catch(() => null);
        return { at, size: stat?.size ?? 0, mtime: stat?.mtimeMs ?? 0 };
      }),
    );
    let total = records.reduce((sum, record) => sum + record.size, 0);
    for (const record of records.sort((a, b) => a.mtime - b.mtime)) {
      if (total <= this.limits.maxTotalBytes) break;
      await fs.rm(record.at, { force: true }).catch(() => {});
      total -= record.size;
    }
  }

  private async names(): Promise<string[]> {
    const names = await fs.readdir(this.dir).catch(() => [] as string[]);
    return names.filter((name) => RECORD.test(name) || name.endsWith('.tmp'));
  }
}
