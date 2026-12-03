import { execFile } from 'node:child_process';
import path from 'node:path';
import type { HeadReason } from '../../shared/documents';
import { findProgram } from './run-file';

export type HeadBytes = { kind: 'bytes'; bytes: Uint8Array } | { kind: 'none'; reason: HeadReason };

const TIMEOUT_MS = 5000;
const MAX_BYTES = 8 * 1024 * 1024;

interface ExecOptions {
  cwd: string;
  env: NodeJS.ProcessEnv;
  timeout: number;
  maxBuffer: number;
}
type ExecError = Error & { code?: string | number; killed?: boolean; stderr?: Buffer | string };
/** Runs a program without a shell and resolves with its output as bytes. */
type Exec = (file: string, args: readonly string[], options: ExecOptions) => Promise<Uint8Array>;

const execBytes: Exec = (file, args, options) =>
  new Promise((resolve, reject) => {
    execFile(file, args, { ...options, encoding: 'buffer', windowsHide: true }, (error, stdout, stderr) =>
      error ? reject(Object.assign(error, { stderr })) : resolve(stdout),
    );
  });

/** The fixed command (SR-19): a repository's config names no program to run, and nothing is fetched. */
export function gitShowArgs(file: string): string[] {
  return ['-c', 'core.fsmonitor=false', '-c', 'protocol.allow=never', '--no-pager', 'show', `HEAD:./${path.basename(file)}`];
}

/** The environment git runs with (SR-19): no system config, no prompts, no lock files, no lazy fetch, messages in English to read. */
export function gitEnv(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return { ...base, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C', LANGUAGE: 'C' };
}

/** What a failed `git show` means for the reader. */
export function headReason(error: ExecError): HeadReason {
  if (error.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') return 'too-large';
  const stderr = String(error.stderr ?? '');
  if (/not a git repository|dubious ownership/i.test(stderr)) return 'not-repo';
  if (/does not exist in 'HEAD'|exists on disk, but not in 'HEAD'|invalid object name 'HEAD'|bad revision 'HEAD'|ambiguous argument 'HEAD/i.test(stderr)) return 'not-committed';
  return 'failed';
}

/**
 * The bytes of `file` as the last commit has them (ADR-040): `git show HEAD:./<name>` in the file's
 * folder, read-only, with the program found on absolute `PATH` entries only.
 */
export function gitHead({ find = () => findProgram('git'), exec = execBytes, env = process.env }: { find?: () => string | null; exec?: Exec; env?: NodeJS.ProcessEnv } = {}) {
  return async (file: string): Promise<HeadBytes> => {
    const git = find();
    if (!git) return { kind: 'none', reason: 'no-git' };
    try {
      const bytes = await exec(git, gitShowArgs(file), { cwd: path.dirname(file), env: gitEnv(env), timeout: TIMEOUT_MS, maxBuffer: MAX_BYTES });
      return { kind: 'bytes', bytes };
    } catch (error) {
      return { kind: 'none', reason: headReason(error as ExecError) };
    }
  };
}
