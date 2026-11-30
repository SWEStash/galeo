// Keeps docs/dependencies.md in step with what the project uses: every package in package.json and every
// Action pinned in the workflows is listed, at the version the doc gives. A version is exact (12.2.0), a
// minor line (4.6.x) or a major line (6.x, or a bare 11 when a row lists several packages as "11 / 4").
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const DOC = 'docs/dependencies.md';
const WORKFLOWS = '.github/workflows';
const PIN = /uses:\s*([\w.-]+\/[\w./-]+)@[0-9a-f]{40}\s*#\s*v(\d[\w.-]*)/g;

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
const names = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

/** Whether `actual` (an exact version) falls within `spec` (12.2.0, 4.6.x, 6.x or 11). */
function matches(spec, actual) {
  const want = spec.split('.').filter((part) => part !== 'x');
  return want.every((part, i) => actual.split('.')[i] === part);
}

/** Rows of the tables whose second column is "Version", by kind ("Package" or "Action"). */
function rows(text) {
  const found = [];
  let kind = null;
  text.split('\n').forEach((line, i) => {
    if (!line.trimStart().startsWith('|')) {
      kind = null;
      return;
    }
    const [first, second] = cells(line);
    if (kind === null) kind = second === 'Version' ? first : '';
    else if (kind && !/^-+$/.test(first)) found.push({ kind, line: i + 1, cells: cells(line) });
  });
  return found;
}

function pinnedActions(root) {
  const pins = new Map();
  const dir = path.join(root, WORKFLOWS);
  if (!existsSync(dir)) return pins;
  for (const file of readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort()) {
    const rel = `${WORKFLOWS}/${file}`;
    for (const [, name, version] of readFileSync(path.join(dir, file), 'utf8').matchAll(PIN)) {
      if (!pins.has(name)) pins.set(name, []);
      pins.get(name).push({ file: rel, version });
    }
  }
  return pins;
}

/** Problems in docs/dependencies.md under `root`, each `{ file, line, message }`. */
export function checkDependencies(root) {
  const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const installed = { ...pkg.dependencies, ...pkg.devDependencies };
  const lockFile = path.join(root, 'package-lock.json');
  const locked = existsSync(lockFile) ? JSON.parse(readFileSync(lockFile, 'utf8')).packages ?? {} : {};
  /** Where a package's version comes from: package.json, or the lockfile for one listed but not direct. */
  const versionOf = (name) =>
    name in installed
      ? { version: installed[name], from: 'package.json' }
      : locked[`node_modules/${name}`] && { version: locked[`node_modules/${name}`].version, from: 'package-lock.json' };
  const pins = pinnedActions(root);
  const problems = [];
  const report = (line, message) => problems.push({ file: DOC, line, message });
  const listed = new Set();

  for (const row of rows(readFileSync(path.join(root, DOC), 'utf8'))) {
    const list = names(row.cells[0]);
    for (const name of list) listed.add(name);
    // A cell that doesn't start with a version points elsewhere ("see the pipeline table").
    if (!/^\d/.test(row.cells[1])) continue;
    const versions = row.cells[1].split('/').map((v) => v.trim());
    if (versions.length !== 1 && versions.length !== list.length) {
      report(row.line, `${list.length} packages but ${versions.length} versions`);
      continue;
    }
    list.forEach((name, i) => {
      const spec = versions.length === 1 ? versions[0] : versions[i];
      if (row.kind === 'Action') {
        for (const pin of pins.get(name) ?? []) {
          if (pin.version !== spec) report(row.line, `${name} is v${pin.version} in ${pin.file}, not ${spec}`);
        }
        return;
      }
      const found = versionOf(name);
      if (!found) report(row.line, `${name} is not in package.json`);
      else if (!matches(spec, found.version)) report(row.line, `${name} is ${found.version} in ${found.from}, not ${spec}`);
    });
  }

  for (const name of Object.keys(installed)) {
    if (!listed.has(name)) report(1, `${name} is in package.json but not listed`);
  }
  for (const [name, [first]] of pins) {
    if (!listed.has(name)) report(1, `${name} is pinned in ${first.file} but not listed`);
  }
  return problems;
}

if (import.meta.main) {
  const problems = checkDependencies(path.resolve(process.argv[2] ?? '.'));
  for (const p of problems) console.error(`${p.file}:${p.line} ${p.message}`);
  if (problems.length > 0) {
    console.error(`\n${problems.length} problem(s): update ${DOC} to match`);
    process.exit(1);
  }
  console.log(`Dependencies OK: ${DOC} matches package.json and the workflows`);
}
