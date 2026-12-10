import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { writeTempTree as tree } from '../../tests/helpers/index.ts';
import { MAN_PAGES, writeManPages } from './man-pages.mjs';

describe('writeManPages', () => {
  it('writes each page gzipped, under the name the packages install it as', () => {
    const root = tree({ 'packaging/linux/galeo.1': '.TH GALEO 1\n', 'packaging/linux/gal.1': '.so man1/galeo.1\n' });
    const out = path.join(root, 'out');
    writeManPages(root, out);
    expect(MAN_PAGES.map((page) => page.installed)).toEqual(['/usr/share/man/man1/galeo.1.gz', '/usr/share/man/man1/gal.1.gz']);
    expect(gunzipSync(readFileSync(path.join(out, 'galeo.1.gz'))).toString()).toBe('.TH GALEO 1\n');
    expect(gunzipSync(readFileSync(path.join(out, 'gal.1.gz'))).toString()).toBe('.so man1/galeo.1\n');
  });

  it.skipIf(process.platform === 'win32')("writes them readable by all and writable by the owner only, whatever the build's umask", () => {
    const root = tree({ 'packaging/linux/galeo.1': '.TH GALEO 1\n', 'packaging/linux/gal.1': '.so man1/galeo.1\n' });
    const umask = process.umask(0o002);
    try {
      writeManPages(root, path.join(root, 'out'));
    } finally {
      process.umask(umask);
    }
    expect(statSync(path.join(root, 'out', 'galeo.1.gz')).mode & 0o777).toBe(0o644);
  });

  it('writes the same bytes on every build, with no time in the gzip header', () => {
    const root = tree({ 'packaging/linux/galeo.1': '.TH GALEO 1\n', 'packaging/linux/gal.1': '.so man1/galeo.1\n' });
    writeManPages(root, path.join(root, 'a'));
    writeManPages(root, path.join(root, 'b'));
    const first = readFileSync(path.join(root, 'a', 'galeo.1.gz'));
    expect(first.equals(readFileSync(path.join(root, 'b', 'galeo.1.gz')))).toBe(true);
    expect(first.readUInt32LE(4)).toBe(0);
  });
});
