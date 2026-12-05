import { workerFormat, type WorkerFormat } from '../../shared/formats';
import type { TaskCount } from '../../shared/watch';
import { detectFormat } from '../formats/registry';
import type { Clock } from '../ports';

/** What the watch panel says of an entry besides its name (ADR-042). */
interface EntryFacts {
  /** Its tasks done of all; null without task items, or when it couldn't be read in time. */
  tasks: TaskCount | null;
  /** Read before (it has a last-seen record, ADR-040), and its text differs from that record. */
  unread: boolean;
}

export interface EntryFactsDeps {
  /** The file's text, at most 1 MB; null when larger or unreadable. */
  read(path: string): Promise<string | null>;
  /** Its task items, done and in all, counted as the page counts them (the task worker). */
  count(text: string, format: WorkerFormat): Promise<TaskCount>;
  /** What the reader last saw of the file (ADR-040), or null. */
  lastSeen(path: string): Promise<string | null>;
  clock: Clock;
  /** Facts arrived: the panel may update. */
  onChange(): void;
  timeoutMs?: number;
  concurrency?: number;
}

interface Wanted {
  path: string;
  /** When the entry last arrived or changed: a new time reads it again. */
  at: number;
}

interface Known extends Wanted {
  key: string;
  facts: EntryFacts | null;
}

const NO_FACTS: EntryFacts = { tasks: null, unread: false };

/**
 * The watch list's task counts and changes since read (ADR-042): each Markdown entry read and counted
 * when it arrives or changes, or when its last-seen text does; at most 4 at a time, each within 1 s.
 */
export class EntryFactsCache {
  private readonly known = new Map<string, Known>();
  /** Bumped when the file's last-seen text changes, so it is compared again. */
  private readonly seenVersions = new Map<string, number>();
  private readonly queue: { path: string; key: string }[] = [];
  private running = 0;

  constructor(private readonly deps: EntryFactsDeps) {}

  /** The entry's facts, once known; undefined for a format without them, or not read yet. */
  get(path: string): EntryFacts | undefined {
    return this.known.get(path)?.facts ?? undefined;
  }

  /** The list as it stands: entries new or changed since their last read are read again; others are forgotten. */
  want(entries: readonly Wanted[]): void {
    const listed = new Set(entries.map((entry) => entry.path));
    for (const path of this.known.keys()) if (!listed.has(path)) this.known.delete(path);
    for (const entry of entries) {
      if (!formatOf(entry.path)) continue;
      const key = `${entry.at}:${this.seenVersions.get(entry.path) ?? 0}`;
      const known = this.known.get(entry.path);
      if (known?.key === key) continue;
      this.known.set(entry.path, { path: entry.path, at: entry.at, key, facts: known?.facts ?? null });
      this.queue.push({ path: entry.path, key });
    }
    this.pump();
  }

  /** The reader saw a new text of `path` (its record was written): its changed state is worked out again. */
  seenChanged(path: string): void {
    this.seenVersions.set(path, (this.seenVersions.get(path) ?? 0) + 1);
    if (this.known.has(path)) this.want([...this.known.values()].map(({ path: each, at }) => ({ path: each, at })));
  }

  private pump(): void {
    const limit = this.deps.concurrency ?? 4;
    while (this.running < limit && this.queue.length > 0) {
      const job = this.queue.shift()!;
      // A later change of the same entry queued a newer job: this one would only be thrown away.
      if (this.known.get(job.path)?.key !== job.key) continue;
      this.running += 1;
      void this.withinTime(this.factsOf(job.path)).then((facts) => {
        this.running -= 1;
        const known = this.known.get(job.path);
        if (known?.key === job.key) {
          known.facts = facts;
          this.deps.onChange();
        }
        this.pump();
      });
    }
  }

  private async factsOf(path: string): Promise<EntryFacts> {
    const format = formatOf(path)!;
    const text = await this.deps.read(path);
    if (text === null) return NO_FACTS;
    const [count, seen] = await Promise.all([this.deps.count(text, format), this.deps.lastSeen(path)]);
    return { tasks: count.total > 0 ? count : null, unread: seen !== null && seen !== text };
  }

  /** The facts, or none past the time limit (or on any failure): a slow file costs only its count. */
  private withinTime(facts: Promise<EntryFacts>): Promise<EntryFacts> {
    return new Promise((resolve) => {
      const stop = this.deps.clock.setTimeout(() => resolve(NO_FACTS), this.deps.timeoutMs ?? 1000);
      facts.then(
        (value) => {
          stop();
          resolve(value);
        },
        () => {
          stop();
          resolve(NO_FACTS);
        },
      );
    });
  }
}

function formatOf(path: string): WorkerFormat | null {
  return workerFormat(detectFormat(path));
}

/** The first line (1-based) of `next` that differs from `before`; past the end, the first added. */
export function firstChange(before: string, next: string): number {
  const old = before.split('\n');
  const now = next.split('\n');
  const differs = now.findIndex((line, index) => line !== old[index]);
  if (differs >= 0) return differs + 1;
  return Math.min(old.length + 1, now.length) || 1;
}
