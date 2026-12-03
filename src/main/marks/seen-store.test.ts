import { mkdtempSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SeenStore } from './seen-store';

const homes: string[] = [];
function folder() {
  const home = mkdtempSync(path.join(tmpdir(), 'galeo-seen-'));
  homes.push(home);
  return path.join(home, 'seen');
}
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

describe('SeenStore', () => {
  it('keeps what was seen of each file, owner-only, under a name that says nothing of the path', async () => {
    const dir = folder();
    const store = new SeenStore(dir);
    await store.write('/d/plan.md', '# Plan\n');
    await store.write('/d/other.md', 'other');
    expect(await store.read('/d/plan.md')).toBe('# Plan\n');
    expect(await new SeenStore(dir).read('/d/other.md')).toBe('other');
    expect(await store.read('/d/never.md')).toBeNull();
    const names = readdirSync(dir);
    expect(names).toHaveLength(2);
    expect(names.join()).not.toContain('plan');
    if (process.platform !== 'win32') {
      expect(statSync(dir).mode & 0o777).toBe(0o700);
      for (const name of names) expect(statSync(path.join(dir, name)).mode & 0o777).toBe(0o600);
    }
  });

  it('writes the newest text when several arrive before a write', async () => {
    const store = new SeenStore(folder());
    void store.write('/d/a.md', 'one');
    void store.write('/d/a.md', 'two');
    await store.write('/d/a.md', 'three');
    expect(await store.read('/d/a.md')).toBe('three');
  });

  it('drops a document over the cap instead of keeping an old text for it', async () => {
    const store = new SeenStore(folder(), { maxDocChars: 10, maxTotalBytes: 1e9 });
    await store.write('/d/a.md', 'short');
    await store.write('/d/a.md', 'x'.repeat(11));
    expect(await store.read('/d/a.md')).toBeNull();
  });

  it('deletes a record that is not gzip, or not of this file, and reads nothing from it', async () => {
    const dir = folder();
    const store = new SeenStore(dir);
    await store.write('/d/a.md', 'seen');
    const [name] = readdirSync(dir);
    writeFileSync(path.join(dir, name!), 'not gzip');
    expect(await store.read('/d/a.md')).toBeNull();
    expect(readdirSync(dir)).toEqual([]);
  });

  it('holds all records under the total, dropping the ones written longest ago', async () => {
    const dir = folder();
    const random = (n: number) => Array.from({ length: n }, () => String.fromCharCode(33 + Math.floor(Math.random() * 90))).join('');
    const store = new SeenStore(dir, { maxDocChars: 1e6, maxTotalBytes: 25_000 });
    await store.write('/d/old.md', random(10_000));
    utimesSync(path.join(dir, readdirSync(dir)[0]!), new Date(1000), new Date(1000));
    await store.write('/d/mid.md', random(10_000));
    await store.write('/d/new.md', random(10_000));
    expect(await store.read('/d/old.md')).toBeNull();
    expect(await store.read('/d/new.md')).not.toBeNull();
  });

  it('sweeps away the records of files no longer kept', async () => {
    const dir = folder();
    const store = new SeenStore(dir);
    await store.write('/d/a.md', 'a');
    await store.write('/d/b.md', 'b');
    await store.sweep(new Set(['/d/b.md']));
    expect(await store.read('/d/a.md')).toBeNull();
    expect(await store.read('/d/b.md')).toBe('b');
  });
});
