import { describe, expect, it } from 'vitest';
import { writeTempTree as tree } from '../tests/helpers/index.ts';
import { checkDependencies } from './check-dependencies.mjs';

const DOC = 'docs/dependencies.md';
const pkg = (dependencies, devDependencies = {}) => JSON.stringify({ dependencies, devDependencies });
const packages = (rows) =>
  `# Dependencies\n\n| Package | Version | Licence | Role |\n|---|---|---|---|\n${rows.join('\n')}\n`;
const actions = (rows) => `\n| Action | Version | Used in | Role |\n|---|---|---|---|\n${rows.join('\n')}\n`;

const problemsIn = (files) => checkDependencies(tree(files)).map((p) => `${p.file}:${p.line} ${p.message}`);

describe('checkDependencies: packages', () => {
  it('accepts exact, minor (x.y.x) and major (x.x) versions that match package.json', () => {
    expect(
      problemsIn({
        'package.json': pkg({ mermaid: '12.2.0', zod: '4.6.7' }, { '@codemirror/view': '6.43.15' }),
        [DOC]: packages([
          '| `mermaid` | 12.2.0 | MIT | Diagrams |',
          '| `zod` | 4.6.x | MIT | Schemas |',
          '| `@codemirror/view` | 6.x | MIT | Editor |',
        ]),
      }),
    ).toEqual([]);
  });

  it('pairs names and versions separated by " / ", or applies one version to every name', () => {
    expect(
      problemsIn({
        'package.json': pkg({ 'remark-parse': '11.0.0', 'remark-gfm': '4.0.1', react: '19.3.1', 'react-dom': '19.3.1' }),
        [DOC]: packages([
          '| `remark-parse`, `remark-gfm` | 11 / 4 | MIT | Markdown |',
          '| `react`, `react-dom` | 19.3.x | MIT | UI |',
        ]),
      }),
    ).toEqual([]);
  });

  it('reports a version that no longer matches package.json', () => {
    expect(
      problemsIn({
        'package.json': pkg({ mermaid: '12.4.0', zod: '4.7.0' }),
        [DOC]: packages(['| `mermaid` | 12.2.0 | MIT | Diagrams |', '| `zod` | 4.6.x | MIT | Schemas |']),
      }),
    ).toEqual([
      'docs/dependencies.md:5 mermaid is 12.4.0 in package.json, not 12.2.0',
      'docs/dependencies.md:6 zod is 4.7.0 in package.json, not 4.6.x',
    ]);
  });

  it('reports a listed package that package.json lacks, and a dependency the doc lacks', () => {
    expect(
      problemsIn({
        'package.json': pkg({ zod: '4.6.7' }, { vite: '8.3.8' }),
        [DOC]: packages(['| `zod` | 4.6.x | MIT | Schemas |', '| `gone` | 1.0.0 | MIT | Removed |']),
      }),
    ).toEqual([
      'docs/dependencies.md:6 gone is not in package.json',
      'docs/dependencies.md:1 vite is in package.json but not listed',
    ]);
  });

  it('reports a row whose names and versions do not pair up', () => {
    expect(
      problemsIn({
        'package.json': pkg({ a: '1.0.0', b: '2.0.0', c: '3.0.0' }),
        [DOC]: packages(['| `a`, `b`, `c` | 1 / 2 | MIT | Three |']),
      }),
    ).toEqual(['docs/dependencies.md:5 3 packages but 2 versions']);
  });

  it('checks a listed transitive package against package-lock.json', () => {
    const lock = JSON.stringify({ packages: { 'node_modules/@codemirror/legacy-modes': { version: '6.5.5' } } });
    expect(
      problemsIn({
        'package.json': pkg({}),
        'package-lock.json': lock,
        [DOC]: packages(['| `@codemirror/legacy-modes` | 6.5.x | MIT | Modes |']),
      }),
    ).toEqual([]);
    expect(
      problemsIn({
        'package.json': pkg({}),
        'package-lock.json': lock,
        [DOC]: packages(['| `@codemirror/legacy-modes` | 6.6.x | MIT | Modes |']),
      }),
    ).toEqual(['docs/dependencies.md:5 @codemirror/legacy-modes is 6.5.5 in package-lock.json, not 6.6.x']);
  });

  it('lists but does not check a row whose version cell is not a version', () => {
    expect(
      problemsIn({
        'package.json': pkg({ 'remark-gfm': '4.0.1' }),
        [DOC]: packages(['| pipeline (`remark-gfm`) | see the pipeline table | MIT | Shared |']),
      }),
    ).toEqual([]);
  });

  it('skips tables whose second column is not a version (fonts, rejected packages)', () => {
    expect(
      problemsIn({
        'package.json': pkg({}),
        [DOC]: '| Package | Reason |\n|---|---|\n| `jschardet` | LGPL |\n\n| Font | Licence |\n|---|---|\n| Inter | OFL |\n',
      }),
    ).toEqual([]);
  });
});

describe('checkDependencies: GitHub Actions', () => {
  const workflow = (version) =>
    `jobs:\n  a:\n    steps:\n      - uses: actions/checkout@${'a'.repeat(40)} # v${version}\n`;

  it('accepts an Action whose version matches every workflow pin', () => {
    expect(
      problemsIn({
        'package.json': pkg({}),
        '.github/workflows/ci.yml': workflow('7.0.1'),
        '.github/workflows/pages.yml': workflow('7.0.1'),
        [DOC]: actions(['| `actions/checkout` | 7.0.1 | CI | Check out |']),
      }),
    ).toEqual([]);
  });

  it('reports a pin that differs from the doc, and a pinned Action the doc lacks', () => {
    expect(
      problemsIn({
        'package.json': pkg({}),
        '.github/workflows/ci.yml': `${workflow('7.1.0')}      - uses: actions/cache@${'b'.repeat(40)} # v5.0.0\n`,
        [DOC]: actions(['| `actions/checkout` | 7.0.1 | CI | Check out |']),
      }),
    ).toEqual([
      'docs/dependencies.md:4 actions/checkout is v7.1.0 in .github/workflows/ci.yml, not 7.0.1',
      'docs/dependencies.md:1 actions/cache is pinned in .github/workflows/ci.yml but not listed',
    ]);
  });
});
