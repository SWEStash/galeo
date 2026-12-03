// A file named with a place to land on, as agents and plans write it (#88): `path:42`, `path:42:7`
// or `path#heading`. The place comes off the end only when the file without it exists and the name as
// typed doesn't, so a file really named `notes:42` still opens.
import type { Place } from '../../shared/tabs';
import { FsError, type FileSystem } from '../ports';

/** What an argument names, if its end is a place. */
interface Placed {
  path: string;
  place: Place;
}

const NUMBER = /^[1-9][0-9]{0,8}$/;

/** The path and place an argument's end spells, if it spells one; the path left may not exist. */
export function splitPlace(arg: string): Placed | null {
  const hash = arg.lastIndexOf('#');
  if (hash > 0) {
    const anchor = arg.slice(hash + 1);
    // A heading's slug, not a folder: `docs#1/plan.md` is a path.
    if (anchor !== '' && !anchor.includes('/') && !anchor.includes('\\')) return { path: arg.slice(0, hash), place: { anchor } };
  }
  const last = arg.lastIndexOf(':');
  if (last <= 0 || !NUMBER.test(arg.slice(last + 1))) return null;
  const before = arg.lastIndexOf(':', last - 1);
  // `path:42:7`, unless what is before the 42 is a Windows drive (`C:42:7` names no file).
  if (before > 1 && NUMBER.test(arg.slice(before + 1, last))) {
    return { path: arg.slice(0, before), place: { line: Number(arg.slice(before + 1, last)), column: Number(arg.slice(last + 1)) } };
  }
  const path = arg.slice(0, last);
  // `C:5` is a drive-relative path on Windows, not line 5 of `C`.
  if (/^[A-Za-z]$/.test(path)) return null;
  return { path, place: { line: Number(arg.slice(last + 1)) } };
}

async function exists(fs: Pick<FileSystem, 'stat'>, path: string): Promise<boolean> {
  try {
    await fs.stat(path);
    return true;
  } catch (error) {
    if (error instanceof FsError) return false;
    throw error;
  }
}

/** Each file as it is to be opened, with its place when its name ends in one and only the rest names a file. */
export async function resolvePlaces(fs: Pick<FileSystem, 'stat'>, files: readonly string[]): Promise<{ path: string; place: Place | null }[]> {
  return Promise.all(
    files.map(async (file) => {
      const placed = splitPlace(file);
      if (!placed || (await exists(fs, file)) || !(await exists(fs, placed.path))) return { path: file, place: null };
      return placed;
    }),
  );
}
