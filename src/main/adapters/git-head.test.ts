import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { findProgram } from './run-file';
import { gitEnv, gitHead, gitShowArgs, headReason } from './git-head';

describe('gitHead', () => {
  it('runs one fixed read-only command in the file’s folder, with no system config, prompts, locks or fetches', async () => {
    const exec = vi.fn().mockResolvedValue(new Uint8Array([104, 105]));
    const head = gitHead({ find: () => '/usr/bin/git', exec, env: { PATH: '/usr/bin', HOME: '/h' } });
    expect(await head('/repo/docs/-plan.md')).toEqual({ kind: 'bytes', bytes: new Uint8Array([104, 105]) });
    const [file, args, options] = exec.mock.calls[0]!;
    expect(file).toBe('/usr/bin/git');
    expect(args).toEqual(['-c', 'core.fsmonitor=false', '-c', 'protocol.allow=never', '--no-pager', 'show', 'HEAD:./-plan.md']);
    expect(options).toMatchObject({ cwd: '/repo/docs', timeout: 5000, maxBuffer: 8 * 1024 * 1024 });
    expect(options.env).toMatchObject({ PATH: '/usr/bin', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_CONFIG_NOSYSTEM: '1' });
  });

  it('without git runs nothing', async () => {
    const exec = vi.fn();
    expect(await gitHead({ find: () => null, exec })('/r/a.md')).toEqual({ kind: 'none', reason: 'no-git' });
    expect(exec).not.toHaveBeenCalled();
  });

  it.each([
    ['fatal: not a git repository (or any of the parent directories): .git', 'not-repo'],
    ["fatal: detected dubious ownership in repository at '/r'", 'not-repo'],
    ["fatal: path 'docs/a.md' exists on disk, but not in 'HEAD'", 'not-committed'],
    ["fatal: path 'a.md' does not exist in 'HEAD'", 'not-committed'],
    ["fatal: invalid object name 'HEAD'.", 'not-committed'],
    ['fatal: something else', 'failed'],
  ])('reads %s as %s', (stderr, reason) => {
    expect(headReason(Object.assign(new Error('x'), { stderr: Buffer.from(stderr) }))).toBe(reason);
  });

  it('reads an output over the cap as too large', () => {
    expect(headReason(Object.assign(new Error('x'), { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' }))).toBe('too-large');
  });

  it('keeps the arguments fixed whatever the name', () => {
    expect(gitShowArgs('/r/--exec=x')).toEqual(gitShowArgs('/r/x').slice(0, -1).concat('HEAD:./--exec=x'));
    expect(gitEnv({})['LC_ALL']).toBe('C');
  });
});

const git = findProgram('git');
describe.skipIf(!git)('gitHead with the real git', () => {
  const home = mkdtempSync(path.join(tmpdir(), 'galeo-git-'));
  const run = (...args: string[]) => execFileSync(git!, args, { cwd: home, env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } });
  afterAll(() => rmSync(home, { recursive: true, force: true }));

  it('gives the committed version, and a reason for a new file, an empty repository and no repository', async () => {
    const head = gitHead();
    run('init', '-q');
    mkdirSync(path.join(home, 'docs'));
    writeFileSync(path.join(home, 'docs', 'plan.md'), 'committed\n');
    expect(await head(path.join(home, 'docs', 'plan.md'))).toEqual({ kind: 'none', reason: 'not-committed' });
    run('add', '.');
    run('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'x');
    writeFileSync(path.join(home, 'docs', 'plan.md'), 'changed\n');
    writeFileSync(path.join(home, 'docs', 'new.md'), 'new\n');
    const shown = await head(path.join(home, 'docs', 'plan.md'));
    expect(shown.kind === 'bytes' && Buffer.from(shown.bytes).toString()).toBe('committed\n');
    expect(await head(path.join(home, 'docs', 'new.md'))).toEqual({ kind: 'none', reason: 'not-committed' });
    const outside = mkdtempSync(path.join(tmpdir(), 'galeo-nogit-'));
    try {
      expect(await head(path.join(outside, 'a.md'))).toEqual({ kind: 'none', reason: 'not-repo' });
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});
