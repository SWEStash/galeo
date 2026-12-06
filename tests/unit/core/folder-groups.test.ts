import { describe, expect, it } from 'vitest';
import { FakeFileSystem } from '../../helpers/fakes';
import { folderGroupName } from '../../../src/core/tabs/folder-groups';

describe('folderGroupName (ADR-043: Group tabs by folder)', () => {
  const fs = new FakeFileSystem({
    '/r/acme/.git/HEAD': 'ref',
    '/r/acme/README.md': '',
    '/r/acme/docs/guide/a.md': '',
    '/r/wt/.git': 'gitdir: /r/acme/.git/worktrees/wt',
    '/r/wt/src/b.md': '',
    '/r/loose/c.md': '',
  });

  it("names a file by its repository's folder and the first folder below it", async () => {
    expect(await folderGroupName(fs, '/r/acme/docs/guide/a.md')).toBe('acme / docs');
    expect(await folderGroupName(fs, '/r/wt/src/b.md')).toBe('wt / src');
  });

  it("puts a file at the repository's top in the repository's own group", async () => {
    expect(await folderGroupName(fs, '/r/acme/README.md')).toBe('acme');
  });

  it('leaves a file outside any repository loose', async () => {
    expect(await folderGroupName(fs, '/r/loose/c.md')).toBeNull();
  });

  it('climbs at most 40 folders', async () => {
    const deep = `/r/acme/${Array.from({ length: 41 }, (_, i) => `f${i}`).join('/')}/x.md`;
    const shallow = `/r/acme/${Array.from({ length: 38 }, (_, i) => `f${i}`).join('/')}/x.md`;
    expect(await folderGroupName(fs, deep)).toBeNull();
    expect(await folderGroupName(fs, shallow)).toBe('acme / f0');
  });

  it('shortens a name longer than a group name may be', async () => {
    const long = 'n'.repeat(70);
    const name = await folderGroupName(new FakeFileSystem({ [`/r/${long}/.git/HEAD`]: '', [`/r/${long}/a.md`]: '' }), `/r/${long}/a.md`);
    expect(name).toHaveLength(60);
    expect(name!.endsWith('…')).toBe(true);
  });
});
