// galeo's man pages (#136): written by hand in packaging/linux, gzipped at packaging time for the .deb and
// the .rpm, which install them where `man` looks.
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

/** Where packaging writes the gzipped pages, for the .deb and .rpm to install. */
export const MAN_OUT = path.resolve(import.meta.dirname, '../../release/man');

/** Each page: its source in the repository, and where the packages install it gzipped. */
export const MAN_PAGES = [
  { source: 'packaging/linux/galeo.1', installed: '/usr/share/man/man1/galeo.1.gz' },
  { source: 'packaging/linux/gal.1', installed: '/usr/share/man/man1/gal.1.gz' },
];

/**
 * Writes each page under `root` into `out` as `<name>.gz`, mode 0644 whatever the umask: the packages install
 * them with the mode they have here. zlib leaves the header's time at 0, so a build repeats.
 */
export function writeManPages(root, out) {
  mkdirSync(out, { recursive: true });
  for (const { source, installed } of MAN_PAGES) {
    const page = path.join(out, path.basename(installed));
    writeFileSync(page, gzipSync(readFileSync(path.join(root, source)), { level: 9 }));
    chmodSync(page, 0o644);
  }
}
