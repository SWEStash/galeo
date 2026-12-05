import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NOTES_TOO_LARGE, type Note } from '../../shared/notes';
import { NotesStore } from './notes-store';

const homes: string[] = [];
function folder() {
  const home = mkdtempSync(path.join(tmpdir(), 'galeo-notes-'));
  homes.push(home);
  return path.join(home, 'notes');
}
afterEach(() => {
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

const note = (id: string, text = 'wrong'): Note => ({ id, line: 3, end: 4, quote: 'Step 3: drop the table.', text, at: 1 });

describe('NotesStore', () => {
  it('keeps each file’s notes, owner-only, under a name that says nothing of the path', async () => {
    const dir = folder();
    const store = new NotesStore(dir);
    await store.write('/d/plan.md', [note('a'), note('b')]);
    await store.write('/d/other.md', [note('c')]);
    expect(await store.read('/d/plan.md')).toEqual([note('a'), note('b')]);
    expect(await new NotesStore(dir).read('/d/other.md')).toEqual([note('c')]);
    expect(await store.read('/d/never.md')).toEqual([]);
    const names = readdirSync(dir);
    expect(names).toHaveLength(2);
    expect(names.join()).not.toContain('plan');
    if (process.platform !== 'win32') {
      expect(statSync(dir).mode & 0o777).toBe(0o700);
      for (const name of names) expect(statSync(path.join(dir, name)).mode & 0o777).toBe(0o600);
    }
  });

  it('writes the newest list when several arrive before a write', async () => {
    const store = new NotesStore(folder());
    void store.write('/d/a.md', [note('a', 'one')]);
    void store.write('/d/a.md', [note('a', 'two')]);
    await store.write('/d/a.md', [note('a', 'three')]);
    expect(await store.read('/d/a.md')).toEqual([note('a', 'three')]);
  });

  it('deletes the record when the list is empty', async () => {
    const dir = folder();
    const store = new NotesStore(dir);
    await store.write('/d/a.md', [note('a')]);
    await store.write('/d/a.md', []);
    expect(readdirSync(dir)).toEqual([]);
  });

  it.each([
    ['not JSON', 'not json'],
    ['of another file', JSON.stringify({ version: 1, path: '/d/b.md', notes: [] })],
    ['with a note past the caps', JSON.stringify({ version: 1, path: '/d/a.md', notes: [{ ...note('a'), quote: 'x'.repeat(2_001) }] })],
  ])('deletes a record %s and reads nothing from it', async (_, body) => {
    const dir = folder();
    const store = new NotesStore(dir);
    await store.write('/d/a.md', [note('a')]);
    const [name] = readdirSync(dir);
    writeFileSync(path.join(dir, name!), body);
    expect(await store.read('/d/a.md')).toEqual([]);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('refuses to write notes over the size cap, keeping the ones it has', async () => {
    const store = new NotesStore(folder(), { maxRecordBytes: 400 });
    await store.write('/d/a.md', [note('a')]);
    expect(() => store.write('/d/a.md', [note('a', 'x'.repeat(400))])).toThrow(NOTES_TOO_LARGE);
    expect(await store.read('/d/a.md')).toEqual([note('a')]);
  });

  it('refuses a record over the size cap unread', async () => {
    const dir = folder();
    await new NotesStore(dir).write('/d/a.md', [note('a', 'x'.repeat(200))]);
    const store = new NotesStore(dir, { maxRecordBytes: 100 });
    expect(await store.read('/d/a.md')).toEqual([]);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('sweeps away the records of files no longer kept', async () => {
    const store = new NotesStore(folder());
    await store.write('/d/a.md', [note('a')]);
    await store.write('/d/b.md', [note('b')]);
    await store.sweep(new Set(['/d/b.md']));
    expect(await store.read('/d/a.md')).toEqual([]);
    expect(await store.read('/d/b.md')).toEqual([note('b')]);
  });
});
