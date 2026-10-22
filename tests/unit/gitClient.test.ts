/**
 * GitSubway Milestone M2 GitClient Unit & Integration Test Suite
 *
 * Verifies headless child_process execution, 8MB maxBuffer error trap
 * and automatic fallback to -n 1000, error resilience, and real-git operations.
 */

import { describe, it, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import child_process from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { GitClient } from '../../src/git/gitClient';
import {
  RAW_SINGLE_COMMIT_STREAM,
  EXPECTED_SINGLE_COMMIT,
  generateCommitSequence
} from '../fixtures/gitFixtures';

describe('GitClient & Subprocess Worker Suite', () => {
  let tempDir: string | null = null;

  afterEach(() => {
    // Reset all node:test mocks
    mock.reset();

    // Clean up temporary repo if created
    if (tempDir && fs.existsSync(tempDir)) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // Windows file locking tolerance
      }
      tempDir = null;
    }
  });

  // ==========================================================================
  // Suite 1: Command Invocation & Arguments Validation
  // ==========================================================================
  describe('1. Subprocess Execution & Arguments Validation', () => {
    it('invokes git log with --all, --topo-order, format delimiters, and maxBuffer 8MB', async () => {
      let capturedCmd = '';
      let capturedArgs: readonly string[] = [];
      let capturedOptions: child_process.ExecFileOptions | null = null;

      mock.method(child_process, 'execFile', ((cmd: string, args: readonly string[], options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        capturedCmd = cmd;
        capturedArgs = args;
        capturedOptions = options;
        callback(null, RAW_SINGLE_COMMIT_STREAM, '');
      }) as unknown as typeof child_process.execFile);

      const client = new GitClient('/test/repo');
      const result = await client.getCommits();

      // Assert command and parameters
      assert.strictEqual(capturedCmd, 'git');
      assert.ok(capturedArgs.includes('log'));
      assert.ok(capturedArgs.includes('--all'));
      assert.ok(capturedArgs.includes('--topo-order'));
      assert.ok(capturedArgs.some((a) => a.startsWith('--format=format:')));
      assert.strictEqual(capturedOptions?.cwd, '/test/repo');
      assert.strictEqual(capturedOptions?.maxBuffer, 8 * 1024 * 1024, 'maxBuffer must be 8MB');
      assert.strictEqual(capturedOptions?.windowsHide, true);

      // Assert parsed output
      assert.strictEqual(result.isDegraded, false);
      assert.strictEqual(result.commits.length, 1);
      assert.deepStrictEqual(result.commits[0], EXPECTED_SINGLE_COMMIT);
      assert.strictEqual(result.totalCount, 1);
    });

    it('honors custom maxCommits configuration when specified', async () => {
      let capturedArgs: readonly string[] = [];

      mock.method(child_process, 'execFile', ((_cmd: string, args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        capturedArgs = args;
        callback(null, RAW_SINGLE_COMMIT_STREAM, '');
      }) as unknown as typeof child_process.execFile);

      const client = new GitClient('/test/repo');
      await client.getCommits({ maxCommits: 500 });

      const nIndex = capturedArgs.indexOf('-n');
      assert.ok(nIndex !== -1, 'Must include -n flag');
      assert.strictEqual(capturedArgs[nIndex + 1], '500');
    });
  });

  // ==========================================================================
  // Suite 2: 8MB maxBuffer Trap & Graceful Fallback
  // ==========================================================================
  describe('2. 8MB maxBuffer Trap & Fallback', () => {
    it('catches ERR_CHILD_PROCESS_STDIO_MAXBUFFER and falls back to -n 1000 with isDegraded: true', async () => {
      let callCount = 0;
      let firstArgs: readonly string[] = [];
      let secondArgs: readonly string[] = [];

      const { rawStream: fallbackStream } = generateCommitSequence(1000);

      mock.method(child_process, 'execFile', ((_cmd: string, args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        callCount++;
        if (callCount === 1) {
          firstArgs = args;
          // Simulate 8MB buffer overflow error thrown by Node
          const maxBufferError: Error & { code?: string } = new RangeError('stdout maxBuffer length exceeded');
          maxBufferError.code = 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
          callback(maxBufferError, '', '');
        } else if (callCount === 2) {
          secondArgs = args;
          // Fallback succeeds with 1,000 commits
          callback(null, fallbackStream, '');
        }
      }) as unknown as typeof child_process.execFile);

      const client = new GitClient('/test/large-repo');
      const result = await client.getCommits();

      // Verifications
      assert.strictEqual(callCount, 2, 'Must have re-executed git upon maxBuffer failure');
      assert.ok(!firstArgs.includes('-n'), 'Initial query must not have -n cap');

      const nIdx = secondArgs.indexOf('-n');
      assert.ok(nIdx !== -1, 'Fallback query must append -n');
      assert.strictEqual(secondArgs[nIdx + 1], '1000', 'Fallback must request recent 1,000 commits');

      assert.strictEqual(result.isDegraded, true, 'Result must be flagged as degraded');
      assert.strictEqual(result.commits.length, 1000);
      assert.strictEqual(result.totalCount, 1000);
      assert.ok(
        result.warning?.includes('1,000') || result.warning?.includes('8MB'),
        'Warning message must inform user of degradation'
      );
    });

    it('throws if fallback query also encounters an unexpected fatal error', async () => {
      let callCount = 0;

      mock.method(child_process, 'execFile', ((_cmd: string, _args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        callCount++;
        if (callCount === 1) {
          const maxBufferError: Error & { code?: string } = new Error('stdout maxBuffer length exceeded');
          maxBufferError.code = 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
          callback(maxBufferError, '', '');
        } else {
          // Second query fails with unexpected disk failure
          callback(new Error('Hardware failure'), '', '');
        }
      }) as unknown as typeof child_process.execFile);

      const client = new GitClient('/test/failing-repo');
      await assert.rejects(
        async () => await client.getCommits(),
        /Hardware failure/
      );
    });
  });

  // ==========================================================================
  // Suite 3: Error Trapping & Resilience
  // ==========================================================================
  describe('3. Error Trapping & Resilience', () => {
    it('handles non-git directory (fatal: not a git repository) gracefully', async () => {
      mock.method(child_process, 'execFile', ((_cmd: string, _args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        const error: Error & { code?: number } = new Error('fatal: not a git repository (or any of the parent directories): .git');
        error.code = 128;
        callback(error, '', error.message);
      }) as unknown as typeof child_process.execFile);

      const client = new GitClient('/non-git-dir');
      const result = await client.getCommits();
      assert.strictEqual(result.commits.length, 0);
      assert.strictEqual(result.totalCount, 0);
      assert.strictEqual(result.isDegraded, false);
    });

    it('handles empty repository (zero commits) without throwing unhandled exception', async () => {
      mock.method(child_process, 'execFile', ((_cmd: string, _args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        const error: Error & { code?: number } = new Error("fatal: your current branch 'main' does not have any commits yet");
        error.code = 128;
        callback(error, '', error.message);
      }) as unknown as typeof child_process.execFile);

      const client = new GitClient('/empty-repo');
      const result = await client.getCommits();
      assert.strictEqual(result.commits.length, 0);
      assert.strictEqual(result.totalCount, 0);
      assert.strictEqual(result.isDegraded, false);
    });

    it('handles missing git executable (ENOENT)', async () => {
      mock.method(child_process, 'execFile', ((_cmd: string, _args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        const error: Error & { code?: string } = new Error('spawn git ENOENT');
        error.code = 'ENOENT';
        callback(error, '', '');
      }) as unknown as typeof child_process.execFile);

      const client = new GitClient('/test/repo');
      await assert.rejects(
        async () => await client.getCommits(),
        (err: unknown) => {
          const e = err as { code?: string; message?: string };
          return e.code === 'ENOENT' || (typeof e.message === 'string' && e.message.includes('git'));
        }
      );
    });
  });

  // ==========================================================================
  // Suite 4: Utility & Helper Methods
  // ==========================================================================
  describe('4. Utility & Helper Methods', () => {
    it('verifyGitAvailable() returns available: true and version string', async () => {
      mock.method(child_process, 'execFile', ((cmd: string, args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        if (cmd === 'git' && args[0] === '--version') {
          callback(null, 'git version 2.46.0\n', '');
        } else {
          callback(new Error('Unknown call'), '', '');
        }
      }) as unknown as typeof child_process.execFile);

      const status = await GitClient.verifyGitAvailable();
      assert.strictEqual(status.available, true);
      assert.ok(status.version?.includes('2.46.0'));
    });

    it('getCommitDiff() retrieves diff between commit and parent', async () => {
      let capturedArgs: readonly string[] = [];

      mock.method(child_process, 'execFile', ((_cmd: string, args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        capturedArgs = args;
        callback(null, 'diff --git a/file.txt b/file.txt\n+new line', '');
      }) as unknown as typeof child_process.execFile);

      const client = new GitClient('/test/repo');
      const diff = await client.getCommitDiff('childHash123', 'parentHash456');

      assert.ok(capturedArgs.includes('diff'));
      assert.ok(capturedArgs.includes('parentHash456'));
      assert.ok(capturedArgs.includes('childHash123'));
      assert.ok(diff.includes('+new line'));
    });
  });

  // ==========================================================================
  // Suite 5: Ephemeral Real-Git Subprocess Integration Test
  // ==========================================================================
  describe('5. Real Git CLI Integration Test', () => {
    it('executes against a live temporary Git repository with branches, merges, and emojis', async () => {
      // 1. Create temporary directory
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gitsubway-test-'));

      // 2. Setup real Git repository using sync helper
      const git = (args: string[]) => child_process.execFileSync('git', args, { cwd: tempDir!, windowsHide: true });
      git(['init', '-b', 'main']);
      git(['config', 'user.email', 'test@gitsubway.com']);
      git(['config', 'user.name', 'GitSubway Bot']);

      // Commit 1 (Root)
      fs.writeFileSync(path.join(tempDir, 'README.md'), '# GitSubway\n');
      git(['add', '.']);
      git(['commit', '-m', 'Initial commit 🎉']);

      // Commit 2 (Feature branch)
      git(['checkout', '-b', 'feature']);
      fs.writeFileSync(path.join(tempDir, 'feature.txt'), 'subway lines');
      git(['add', '.']);
      git(['commit', '-m', 'feat(core): add subway lines 🚇']);
      git(['tag', 'v1.0.0']);

      // Commit 3 (Merge on main)
      git(['checkout', 'main']);
      git(['merge', '--no-ff', 'feature', '-m', 'Merge feature into main']);

      // 3. Execute unmocked GitClient
      const realClient = new GitClient(tempDir);
      const result = await realClient.getCommits();

      // 4. Assertions
      assert.strictEqual(result.isDegraded, false);
      assert.strictEqual(result.commits.length, 3, 'Must have parsed all 3 commits');

      const mergeCommit = result.commits[0];
      assert.strictEqual(mergeCommit.parentHashes.length, 2, 'Merge commit must have 2 parents');
      assert.ok(mergeCommit.refs.includes('HEAD -> main'));

      const featureCommit = result.commits[1];
      assert.ok(featureCommit.subject.includes('🚇'));
      assert.ok(featureCommit.refs.includes('tag: v1.0.0') || featureCommit.refs.includes('feature'));

      const rootCommit = result.commits[2];
      assert.strictEqual(rootCommit.parentHashes.length, 0, 'Root commit must have 0 parents');
      assert.ok(rootCommit.subject.includes('🎉'));
    });
  });
});
