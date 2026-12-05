import { describe, expect, it, vi } from 'vitest';
import { EntryFactsCache, firstChange, type EntryFactsDeps } from '../../../src/core/watch/entry-facts';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(files: Record<string, string>, seen: Record<string, string> = {}, extra: Partial<EntryFactsDeps> = {}) {
  const onChange = vi.fn();
  const deps: EntryFactsDeps = {
    read: vi.fn(async (path: string) => files[path] ?? null),
    count: vi.fn(async (text: string) => {
      const total = (text.match(/- \[[ x]\]/g) ?? []).length;
      return { done: (text.match(/- \[x\]/g) ?? []).length, total };
    }),
    lastSeen: vi.fn(async (path: string) => seen[path] ?? null),
    clock: { now: () => 0, setTimeout: (callback, ms) => {
      const timer = setTimeout(callback, ms);
      return () => clearTimeout(timer);
    } },
    onChange,
    ...extra,
  };
  return { cache: new EntryFactsCache(deps), deps, onChange };
}
const entry = (path: string, at = 1) => ({ path, at });

describe('EntryFactsCache', () => {
  it("counts a Markdown entry's tasks, and none for a file without any or another format", async () => {
    const { cache, onChange, deps } = setup({ '/w/plan.md': '- [x] a\n- [ ] b\n', '/w/notes.md': 'text', '/w/log.txt': '- [ ] x' });
    cache.want([entry('/w/plan.md'), entry('/w/notes.md'), entry('/w/log.txt')]);
    await flush();
    expect(cache.get('/w/plan.md')).toEqual({ tasks: { done: 1, total: 2 }, unread: false });
    expect(cache.get('/w/notes.md')).toEqual({ tasks: null, unread: false });
    expect(cache.get('/w/log.txt')).toBeUndefined();
    expect(deps.read).not.toHaveBeenCalledWith('/w/log.txt');
    expect(onChange).toHaveBeenCalled();
  });

  it('says an entry is unread when its text differs from what was last seen, and not without a record', async () => {
    const { cache } = setup({ '/w/a.md': 'new', '/w/b.md': 'same', '/w/c.md': 'x' }, { '/w/a.md': 'old', '/w/b.md': 'same' });
    cache.want([entry('/w/a.md', 1), entry('/w/b.md', 1), entry('/w/c.md', 1)]);
    await flush();
    expect(cache.get('/w/a.md')?.unread).toBe(true);
    expect(cache.get('/w/b.md')?.unread).toBe(false);
    expect(cache.get('/w/c.md')?.unread).toBe(false);
  });

  it('reads again only when an entry changed, or its last-seen text did', async () => {
    const files = { '/w/a.md': 'v1' };
    const seen: Record<string, string> = { '/w/a.md': 'v0' };
    const { cache, deps } = setup(files, seen);
    cache.want([entry('/w/a.md', 1)]);
    await flush();
    cache.want([entry('/w/a.md', 1)]);
    await flush();
    expect(deps.read).toHaveBeenCalledTimes(1);
    seen['/w/a.md'] = 'v1';
    cache.seenChanged('/w/a.md');
    await flush();
    expect(cache.get('/w/a.md')?.unread).toBe(false);
    cache.want([entry('/w/a.md', 2)]);
    await flush();
    expect(deps.read).toHaveBeenCalledTimes(3);
  });

  it('runs at most 4 reads at a time', async () => {
    let running = 0;
    let most = 0;
    const files = Object.fromEntries(Array.from({ length: 10 }, (_, n) => [`/w/${n}.md`, '- [ ] x']));
    const { cache } = setup(files, {}, {
      read: async (path) => {
        most = Math.max(most, ++running);
        await flush();
        running -= 1;
        return files[path] ?? null;
      },
    });
    cache.want(Object.keys(files).map((path) => entry(path)));
    for (let n = 0; n < 10; n++) await flush();
    expect(most).toBe(4);
    expect(Object.keys(files).every((path) => cache.get(path)?.tasks?.total === 1)).toBe(true);
  });

  it('gives no count for a file it cannot read, or one that takes past the time limit', async () => {
    const { cache } = setup({}, {}, { read: async (path) => (path.endsWith('slow.md') ? new Promise(() => {}) : null), timeoutMs: 10 });
    cache.want([entry('/w/gone.md'), entry('/w/slow.md')]);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(cache.get('/w/gone.md')).toEqual({ tasks: null, unread: false });
    expect(cache.get('/w/slow.md')).toEqual({ tasks: null, unread: false });
  });

  it('forgets entries no longer listed', async () => {
    const { cache } = setup({ '/w/a.md': '- [ ] a' });
    cache.want([entry('/w/a.md')]);
    await flush();
    cache.want([]);
    expect(cache.get('/w/a.md')).toBeUndefined();
  });
});

describe('firstChange', () => {
  it('finds the first line that differs, or the first added after the end', () => {
    expect(firstChange('a\nb\nc', 'a\nB\nc')).toBe(2);
    expect(firstChange('a\nb', 'a\nb\nc')).toBe(3);
    expect(firstChange('a\nb\nc', 'a\nb')).toBe(2);
    expect(firstChange('same', 'same')).toBe(1);
  });
});
