import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { launchInfoText } from '../../../src/core/usage';

const read = (file: string) => readFileSync(path.resolve(import.meta.dirname, '../../..', file), 'utf8');

/**
 * The flags `src/core/argv.ts` reads, as a user types them: its quoted option names, without the `=`
 * forms, the separators and the launcher's own `--galeo-…` flags.
 */
function flags(): string[] {
  const names = [...read('src/core/argv.ts').matchAll(/'(-[-a-z]*)=?'/g)].map((m) => m[1]!);
  return [...new Set(names)].filter((name) => name !== '-' && name !== '--' && !name.startsWith('--galeo-')).sort();
}

/** The man page's text with roff's escaped hyphens (`\-`) read as hyphens. */
const manPage = read('packaging/linux/galeo.1').replaceAll('\\-', '-');
const help = launchInfoText('help', '1.2.3');
/** `gal`'s one-line usage, printed with an argument error. */
const galUsage = /usage: (galeo .*)\\n/.exec(read('bin/gal'))?.[1] ?? '';
const guide = read('docs/guide/command-line.md');

describe("galeo's command-line flags", () => {
  it('are read from argv.ts', () => {
    expect(flags()).toEqual(['--help', '--new-window', '--no-sandbox', '--profile', '--version', '--watch', '-h']);
  });

  it.each([
    ['--help', help],
    ['the man page', manPage],
    ["gal's usage line", galUsage],
    ["the guide's command-line page", guide],
  ])('are all in %s', (_, text) => {
    for (const flag of flags()) expect(text, flag).toMatch(new RegExp(`(?<![-\\w])${flag}(?![-\\w])`));
  });
});

describe('galeo --version', () => {
  it('names the program and its version', () => {
    expect(launchInfoText('version', '1.2.3')).toBe('galeo 1.2.3\n');
  });
});

describe('the man pages', () => {
  it('have the sections a man page is read for, and send the reader to the guide', () => {
    for (const section of ['NAME', 'SYNOPSIS', 'DESCRIPTION', 'OPTIONS', 'FILES', 'EXIT STATUS', 'SEE ALSO']) {
      expect(manPage).toMatch(new RegExp(`^\\.SH "?${section}"?$`, 'm'));
    }
    expect(manPage).toContain('https://swestash.github.io/galeo/docs/');
  });

  it('give gal the same page', () => {
    expect(read('packaging/linux/gal.1')).toBe('.so man1/galeo.1\n');
  });
});
