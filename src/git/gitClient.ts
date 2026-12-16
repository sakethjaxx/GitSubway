import * as childProcess from 'node:child_process';
import type {
  RawCommit,
  GitFetchResult,
  GitError,
  GitLogOptions,
  GitAvailabilityResult
} from './gitTypes';
import { GIT_LOG_BASE_ARGS, parseGitLogOutput } from './streamParser';

export const DEFAULT_MAX_BUFFER = 8 * 1024 * 1024; // 8MB safety buffer cap
export const DEFAULT_FALLBACK_LIMIT = 1000;         // Fallback commit count on buffer overflow

export type ExecFileRunner = (
  file: string,
  args: readonly string[],
  options: childProcess.ExecFileOptions
) => Promise<{ stdout: string; stderr: string }>;

/**
 * Standard default runner invoking childProcess.execFile wrapped in a Promise.
 * Calling childProcess.execFile dynamically ensures mocks applied via
 * node:test mock.method(child_process, 'execFile', ...) are cleanly intercepted.
 */
export const defaultExecFileRunner: ExecFileRunner = (
  file: string,
  args: readonly string[],
  options: childProcess.ExecFileOptions
): Promise<{ stdout: string; stderr: string }> => {
  return new Promise((resolve, reject) => {
    childProcess.execFile(file, args as string[], options, (error, stdout, stderr) => {
      if (error) {
        // Ensure stderr is attached to error object if available
        if (stderr && typeof error === 'object' && !('stderr' in error)) {
          (error as Record<string, unknown>).stderr = stderr;
        }
        reject(error);
      } else {
        resolve({ stdout: stdout as string, stderr: stderr as string });
      }
    });
  });
};

// --- Error Classification Predicates ---

export function isMaxBufferError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { code?: string; message?: string };
  return (
    err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ||
    (typeof err.message === 'string' && err.message.includes('maxBuffer'))
  );
}

export function isNotAGitRepoError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { stderr?: string; message?: string };
  const combined = `${err.stderr || ''} ${err.message || ''}`.toLowerCase();
  return combined.includes('not a git repository');
}

export function isGitNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { code?: string | number; message?: string };
  return (
    err.code === 'ENOENT' ||
    (typeof err.message === 'string' && err.message.includes('ENOENT'))
  );
}

export function isEmptyRepoError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const err = error as { stderr?: string; message?: string };
  const combined = `${err.stderr || ''} ${err.message || ''}`.toLowerCase();
  return (
    combined.includes('does not have any commits yet') ||
    combined.includes('unknown revision or path not in the working tree') ||
    combined.includes('bad revision') ||
    combined.includes('unknown revision')
  );
}

export function classifyGitError(error: unknown): GitError {
  if (isGitNotFoundError(error)) {
    return {
      type: 'GIT_NOT_FOUND',
      message: 'Git executable not found in PATH. Please install Git to use GitSubway.',
      rawError: error
    };
  }
  if (isNotAGitRepoError(error)) {
    return {
      type: 'NOT_A_GIT_REPOSITORY',
      message: 'The selected folder is not a Git repository.',
      rawError: error
    };
  }
  if (isEmptyRepoError(error)) {
    return {
      type: 'EMPTY_REPOSITORY',
      message: 'The Git repository has no commits yet.',
      rawError: error
    };
  }
  if (isMaxBufferError(error)) {
    return {
      type: 'BUFFER_OVERFLOW',
      message: 'Git log output exceeded the 8MB buffer safety threshold.',
      rawError: error
    };
  }
  const msg = error instanceof Error ? error.message : String(error);
  return {
    type: 'EXECUTION_FAILED',
    message: `Git command failed: ${msg}`,
    rawError: error
  };
}

// --- Primary Log Fetch Function ---

export async function fetchGitLog(
  repoPath: string,
  options?: GitLogOptions,
  customRunner?: ExecFileRunner | undefined,
  customParser?: ((output: string) => RawCommit[]) | undefined
): Promise<GitFetchResult> {
  const runner = customRunner ?? defaultExecFileRunner;
  const parser = customParser ?? parseGitLogOutput;
  const gitPath = options?.gitPath ?? 'git';
  const maxBuffer = options?.maxBuffer ?? DEFAULT_MAX_BUFFER;
  const fallbackLimit = options?.fallbackLimit ?? DEFAULT_FALLBACK_LIMIT;

  const offset = options?.skip ? ['--skip=' + options.skip] : [];
  const args = [...GIT_LOG_BASE_ARGS, ...offset];
  if (options?.maxCommits !== undefined && options.maxCommits > 0) {
    args.push('-n', String(options.maxCommits));
  }

  const execOptions: childProcess.ExecFileOptions = {
    cwd: repoPath,
    maxBuffer,
    windowsHide: true,
    encoding: 'utf8'
  };

  try {
    const { stdout } = await runner(gitPath, args, execOptions);

    if (!stdout || stdout.trim().length === 0) {
      return {
        commits: [],
        isDegraded: false,
        totalCount: 0
      };
    }

    const commits = parser(stdout);
    return {
      commits,
      isDegraded: false,
      totalCount: commits.length
    };
  } catch (error: unknown) {
    // 1. Buffer Safety Trap & Auto-Fallback to -n 1000
    if (isMaxBufferError(error)) {
      try {
        const fallbackArgs = [...GIT_LOG_BASE_ARGS, ...offset, '-n', String(fallbackLimit)];
        const { stdout: fallbackStdout } = await runner(gitPath, fallbackArgs, execOptions);
        const commits = parser(fallbackStdout);

        return {
          commits,
          isDegraded: true,
          totalCount: commits.length,
          warning: `Repository history exceeds 8MB buffer safety limit. Displaying the most recent ${fallbackLimit} commits.`
        };
      } catch (fallbackError: unknown) {
        // If fallback succeeds or identifies an empty repo
        if (isEmptyRepoError(fallbackError)) {
          return {
            commits: [],
            isDegraded: false,
            totalCount: 0
          };
        }
        // Unexpected fatal error in fallback (e.g. disk or process crash)
        throw fallbackError;
      }
    }

    // 2. Empty Repository Check (Valid zero-commit state)
    if (isEmptyRepoError(error)) {
      return {
        commits: [],
        isDegraded: false,
        totalCount: 0
      };
    }

    // 3. Not a Git Repository Check
    if (isNotAGitRepoError(error)) {
      return {
        commits: [],
        isDegraded: false,
        totalCount: 0,
        error: {
          type: 'NOT_A_GIT_REPOSITORY',
          message: 'The selected folder is not a Git repository.',
          rawError: error
        }
      };
    }

    // 4. Suppress errors mode if explicitly requested
    if (options?.suppressErrors) {
      return {
        commits: [],
        isDegraded: false,
        totalCount: 0,
        error: classifyGitError(error)
      };
    }

    // 5. Missing Git executable (ENOENT) or other fatal process errors
    throw error;
  }
}

// --- Helper: Commit Diff Extraction ---

export async function getCommitDiff(
  repoPath: string,
  hash: string,
  parentHash?: string,
  options?: { gitPath?: string; maxBuffer?: number },
  customRunner?: ExecFileRunner | undefined
): Promise<string> {
  const runner = customRunner ?? defaultExecFileRunner;
  const gitPath = options?.gitPath ?? 'git';
  const maxBuffer = options?.maxBuffer ?? DEFAULT_MAX_BUFFER;

  const args: string[] = parentHash
    ? ['diff', parentHash, hash]
    : ['show', '--format=', hash];

  try {
    const { stdout } = await runner(gitPath, args, {
      cwd: repoPath,
      maxBuffer,
      windowsHide: true,
      encoding: 'utf8'
    });
    return stdout;
  } catch (error: unknown) {
    if (isMaxBufferError(error)) {
      return `Diff output exceeded buffer safety limit (8MB) for commit ${hash}.`;
    }
    const message = error instanceof Error ? error.message : String(error);
    return `Unable to load diff for commit ${hash}: ${message}`;
  }
}

// --- Helper: Verify Git Availability ---

export async function verifyGitAvailable(
  gitPath: string = 'git',
  customRunner?: ExecFileRunner | undefined
): Promise<GitAvailabilityResult> {
  const runner = customRunner ?? defaultExecFileRunner;
  try {
    const { stdout } = await runner(gitPath, ['--version'], {
      windowsHide: true,
      encoding: 'utf8'
    });
    return {
      available: true,
      version: stdout.trim()
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    const result: GitAvailabilityResult = {
      available: false,
      error: isGitNotFoundError(error)
        ? 'Git executable not found in PATH.'
        : `Git check failed: ${message}`
    };
    return result;
  }
}

// --- Object-Oriented Client Wrapper ---

export class GitClient {
  private readonly repoPath: string;
  private readonly gitPath: string;
  private readonly maxBuffer: number;
  private readonly fallbackLimit: number;
  private readonly maxCommits?: number | undefined;
  private readonly runner?: ExecFileRunner | undefined;
  private readonly parser?: ((output: string) => RawCommit[]) | undefined;

  constructor(
    repoPath: string,
    options?: GitLogOptions & { runner?: ExecFileRunner | undefined; parser?: ((output: string) => RawCommit[]) | undefined }
  ) {
    this.repoPath = repoPath;
    this.gitPath = options?.gitPath ?? 'git';
    this.maxBuffer = options?.maxBuffer ?? DEFAULT_MAX_BUFFER;
    this.fallbackLimit = options?.fallbackLimit ?? DEFAULT_FALLBACK_LIMIT;
    if (options?.maxCommits !== undefined) {
      this.maxCommits = options.maxCommits;
    }
    if (options?.runner !== undefined) {
      this.runner = options.runner;
    }
    if (options?.parser !== undefined) {
      this.parser = options.parser;
    }
  }

  private async output(args: string[]): Promise<string> {
    const { stdout } = await (this.runner ?? defaultExecFileRunner)(this.gitPath, args, {
      cwd: this.repoPath, maxBuffer: this.maxBuffer, windowsHide: true
    });
    return stdout;
  }

  async getWorkingTreeStatus() {
    const data = await this.output(['--no-optional-locks', 'status', '--porcelain=v1', '-z', '-uall']);
    const files = data.split('\0');
    let staged = 0, modified = 0, untracked = 0;
    for (let i = 0; i < files.length; i++) {
      const entry = files[i];
      if (!entry) continue;
      if (entry.startsWith('??')) { untracked++; continue; }
      if (entry[0] !== ' ') staged++;
      if (entry[1] !== ' ') modified++;
      if (/[RC]/.test(entry.slice(0, 2))) i++;
    }
    return { staged, modified, untracked };
  }

  async workingTreeStation(): Promise<RawCommit | undefined> {
    const { staged, modified, untracked } = await this.getWorkingTreeStatus();
    if (!staged && !modified && !untracked) return;
    const head = (await this.output(['rev-parse', '--verify', 'HEAD']).catch(() => '')).trim();
    return {
      hash: 'WORKING_TREE', shortHash: 'WIP', parentHashes: head ? [head] : [],
      subject: 'Uncommitted Changes', refs: [], relativeDate: 'now',
      authorName: `${staged} staged · ${modified} modified · ${untracked} untracked`
    };
  }

  async workingTreeDiff() {
    const args = ['diff', '--no-ext-diff'];
    const head = await this.output(['rev-parse', '--verify', 'HEAD']).catch(() => '');
    if (head) return this.output([...args, 'HEAD']);
    return (await this.output([...args, '--cached'])) + (await this.output(args));
  }

  public getRepoPath(): string {
    return this.repoPath;
  }

  /**
   * Primary method to fetch commits from git log.
   */
  public async getCommits(options?: GitLogOptions): Promise<GitFetchResult> {
    const mergedOptions: GitLogOptions = {
      gitPath: options?.gitPath ?? this.gitPath,
      maxBuffer: options?.maxBuffer ?? this.maxBuffer,
      fallbackLimit: options?.fallbackLimit ?? this.fallbackLimit
    };

    if (options?.skip) mergedOptions.skip = options.skip;
    const effectiveMaxCommits = options?.maxCommits ?? this.maxCommits;
    if (effectiveMaxCommits !== undefined) {
      mergedOptions.maxCommits = effectiveMaxCommits;
    }

    if (options?.suppressErrors !== undefined) {
      mergedOptions.suppressErrors = options.suppressErrors;
    }

    return fetchGitLog(
      this.repoPath,
      mergedOptions,
      this.runner,
      this.parser
    );
  }

  /**
   * Alias for getCommits() to match alternative naming conventions.
   */
  public async getLog(options?: GitLogOptions): Promise<GitFetchResult> {
    return this.getCommits(options);
  }

  /**
   * Retrieves unified diff between a commit and its parent (or commit patch if root).
   */
  public async getCommitDiff(hash: string, parentHash?: string): Promise<string> {
    const options: { gitPath: string; maxBuffer: number } = {
      gitPath: this.gitPath,
      maxBuffer: this.maxBuffer
    };
    return getCommitDiff(
      this.repoPath,
      hash,
      parentHash,
      options,
      this.runner
    );
  }

  /**
   * Verifies if Git binary is available and executable.
   */
  public static async verifyGitAvailable(
    gitPath: string = 'git',
    customRunner?: ExecFileRunner | undefined
  ): Promise<GitAvailabilityResult> {
    return verifyGitAvailable(gitPath, customRunner);
  }

  public async verifyGitAvailable(): Promise<GitAvailabilityResult> {
    return GitClient.verifyGitAvailable(this.gitPath, this.runner);
  }

  private async run(args: string[], ...refs: string[]) {
    if (refs.some(ref => !ref || ref.startsWith('-'))) return { success: false, error: 'Invalid Git reference' };
    try {
      await this.output([...args, ...refs]);
      return { success: true };
    } catch (err) {
      return { success: false, error: String(err) };
    }
  }

  fetch() { return this.run(['fetch']); }
  pull() { return this.run(['pull', '--no-edit']); }
  push() { return this.run(['push']); }
  cherryPick(hash: string) { return this.run(['cherry-pick'], hash); }
  revert(hash: string) { return this.run(['revert', '--no-edit'], hash); }
  merge(ref: string) { return this.run(['merge', '--no-edit'], ref); }
  createTag(name: string, hash: string) { return this.run(['tag'], name, hash); }
  stashPop(ref: string) { return this.run(['stash', 'pop'], ref); }
  stashDrop(ref: string) { return this.run(['stash', 'drop'], ref); }

  checkout(target: string) { return this.run(['checkout'], target); }

  createBranch(name: string, startPoint: string) {
    return this.run(['checkout', '-b'], name, startPoint);
  }

  reset(target: string, mode: 'soft' | 'hard') {
    return this.run(['reset', '--' + mode], target);
  }

  public async init(initialCommitMessage?: string): Promise<{ success: boolean; error?: string }> {
    const runner = this.runner ?? defaultExecFileRunner;
    try {
      await runner(this.gitPath, ['init'], {
        cwd: this.repoPath,
        windowsHide: true
      });
      if (initialCommitMessage) {
        await runner(this.gitPath, ['add', '-A'], { cwd: this.repoPath, windowsHide: true });
        await runner(this.gitPath, ['commit', '-m', initialCommitMessage, '--allow-empty'], {
          cwd: this.repoPath,
          windowsHide: true
        });
      }
      return { success: true };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      return { success: false, error: errorMsg };
    }
  }

  public async getBranches(): Promise<string[]> {
    const runner = this.runner ?? defaultExecFileRunner;
    try {
      const { stdout } = await runner(this.gitPath, ['branch', '--list', '--all', '--format=%(refname:short)'], {
        cwd: this.repoPath,
        windowsHide: true
      });
      return stdout.split(/\r?\n/).map(b => b.trim()).filter(Boolean);
    } catch {
      return [];
    }
  }
}

