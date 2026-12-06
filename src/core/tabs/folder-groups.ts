import { fileName, folderOf } from '../../shared/paths';
import { GROUP_NAME_MAX } from '../../shared/tabs';
import type { FileSystem } from '../ports';
import { findGitRoot } from '../quick-open/git-root';

/** How far up from a file *Group tabs by folder* looks for `.git` (ADR-043). */
const LEVELS = 40;

/**
 * The group *Group tabs by folder* puts a file in (ADR-043): its repository's folder and the first
 * folder below it (`acme / docs`), or the repository's alone for a file at its top. Null outside any
 * repository. Reads only whether `.git` exists in the folders above the file.
 */
export async function folderGroupName(fs: Pick<FileSystem, 'stat'>, path: string): Promise<string | null> {
  const root = await findGitRoot(fs, folderOf(path), LEVELS);
  if (root === null) return null;
  const below = path.slice(root.length).split(/[\\/]/).filter(Boolean);
  const name = below.length > 1 ? `${fileName(root)} / ${below[0]}` : fileName(root);
  return name.length > GROUP_NAME_MAX ? `${name.slice(0, GROUP_NAME_MAX - 1)}…` : name;
}
