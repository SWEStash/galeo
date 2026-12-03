import { describe, expect, it } from 'vitest';
import { FsError, type FileStat } from '../ports';
import { resolvePlaces, splitPlace } from './place';

describe('splitPlace', () => {
  it.each([
    ['/d/plan.md:42', { path: '/d/plan.md', place: { line: 42 } }],
    ['/d/plan.md:42:7', { path: '/d/plan.md', place: { line: 42, column: 7 } }],
    ['/d/plan.md#next-steps', { path: '/d/plan.md', place: { anchor: 'next-steps' } }],
    ['C:\\d\\plan.md:3', { path: 'C:\\d\\plan.md', place: { line: 3 } }],
    ['C:\\d\\plan.md:3:9', { path: 'C:\\d\\plan.md', place: { line: 3, column: 9 } }],
    ['/d/a:b.md:5', { path: '/d/a:b.md', place: { line: 5 } }],
  ])('reads %s', (arg, expected) => {
    expect(splitPlace(arg)).toEqual(expected);
  });

  it.each(['/d/plan.md', '/d/plan.md:', '/d/plan.md:0', '/d/plan.md:x', '/d/plan.md:-3', '/d/plan.md#', '/d/c#/plan.md', 'C:5', '#top', '/d/plan.md:1234567890'])('finds no place in %s', (arg) => {
    expect(splitPlace(arg)).toBeNull();
  });
});

describe('resolvePlaces', () => {
  const fs = (existing: string[]) => ({
    stat: async (path: string): Promise<FileStat> => {
      if (existing.includes(path)) return { kind: 'file', size: 1, mtimeMs: 0, id: path, executable: false };
      throw new FsError('ENOENT', path);
    },
  });

  it('takes the place off when only the file without it exists', async () => {
    expect(await resolvePlaces(fs(['/d/plan.md']), ['/d/plan.md:42:7', '/d/plan.md#top', '/d/plan.md'])).toEqual([
      { path: '/d/plan.md', place: { line: 42, column: 7 } },
      { path: '/d/plan.md', place: { anchor: 'top' } },
      { path: '/d/plan.md', place: null },
    ]);
  });

  it('opens a file whose name really ends in a place as it is named', async () => {
    expect(await resolvePlaces(fs(['/d/notes:42', '/d/notes']), ['/d/notes:42'])).toEqual([{ path: '/d/notes:42', place: null }]);
  });

  it('leaves a name as typed when neither it nor the file without its place exists', async () => {
    expect(await resolvePlaces(fs([]), ['/d/gone.md:3'])).toEqual([{ path: '/d/gone.md:3', place: null }]);
  });
});
