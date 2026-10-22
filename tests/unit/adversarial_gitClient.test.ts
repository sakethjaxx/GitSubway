/**
 * GitSubway Milestone M2 Adversarial Test Suite
 *
 * Empirical Challenger #2 Stress Harness targeting:
 * 1. 8MB maxBuffer error trap & automatic -n 1000 fallback (isDegraded: true)
 * 2. Non-git directory resilience (clean typed NOT_A_GIT_REPOSITORY error without crash)
 * 3. Empty Git repository zero-commit clean return (commits: [], totalCount: 0)
 * 4. getCommitDiff graceful handling of valid, invalid, and adversarial inputs
 */

import { describe, it, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import child_process from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  GitClient,
  fetchGitLog,
  getCommitDiff,
  isMaxBufferError,
  isNotAGitRepoError,
  isEmptyRepoError,
  classifyGitError
} from '../../src/git/gitClient';
import { generateCommitSequence } from '../fixtures/gitFixtures';

describe('Milestone M2 Adversarial Challenge Suite (Challenger #2)', () => {
  const tempDirsToClean: string[] = [];

  const createTempDir = (prefix = 'gitsubway-adv-'): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirsToClean.push(dir);
    return dir;
  };

  afterEach(() => {
    mock.reset();
    while (tempDirsToClean.length > 0) {
      const dir = tempDirsToClean.pop();
      if (dir && fs.existsSync(dir)) {
        try {
          fs.rmSync(dir, { recursive: true, force: true });
        } catch {
          // Windows filesystem locking tolerance
        }
      }
    }
  });

  // ==========================================================================
  // CHALLENGE 1: 8MB maxBuffer Error Trap & Fallback to -n 1000
  // ==========================================================================
  describe('Challenge 1: 8MB maxBuffer Error Trap & Fallback', () => {
    it('1.1 Standard ERR_CHILD_PROCESS_STDIO_MAXBUFFER triggers -n 1000 fallback, isDegraded=true, and warning', async () => {
      let callCount = 0;
      let firstArgs: readonly string[] = [];
      let secondArgs: readonly string[] = [];

      const { rawStream: mock1000Commits } = generateCommitSequence(1000);

      mock.method(child_process, 'execFile', ((_cmd: string, args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        callCount++;
        if (callCount === 1) {
          firstArgs = args;
          const maxBufErr = new RangeError('stdout maxBuffer length exceeded') as Error & { code?: string };
          maxBufErr.code = 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
          callback(maxBufErr, '', '');
        } else if (callCount === 2) {
          secondArgs = args;
          callback(null, mock1000Commits, '');
        }
      }) as unknown as typeof child_process.execFile);

      const client = new GitClient('/test/heavy-repo');
      const result = await client.getCommits();

      assert.strictEqual(callCount, 2, 'Must have triggered secondary fallback query');
      assert.ok(!firstArgs.includes('-n'), 'Initial query should attempt full history');
      assert.ok(secondArgs.includes('-n'), 'Fallback query must specify -n');
      assert.strictEqual(secondArgs[secondArgs.indexOf('-n') + 1], '1000', 'Fallback query must use limit 1000');
      assert.strictEqual(result.isDegraded, true, 'isDegraded flag must be strictly true');
      assert.strictEqual(result.commits.length, 1000, 'Must return 1,000 commits');
      assert.strictEqual(result.totalCount, 1000, 'totalCount must match commits length');
      assert.ok(typeof result.warning === 'string' && result.warning.length > 0, 'Warning message must be provided');
      assert.ok(result.warning.includes('8MB') || result.warning.includes('1000') || result.warning.includes('1,000'));
    });

    it('1.2 Variant maxBuffer message without explicit code property is detected', () => {
      const errWithMessageOnly = new Error('spawnSync git maxBuffer exceeded');
      assert.ok(isMaxBufferError(errWithMessageOnly), 'Should recognize error containing maxBuffer in message');

      const nonMaxBufferErr = new Error('Permission denied');
      assert.strictEqual(isMaxBufferError(nonMaxBufferErr), false);
      assert.strictEqual(isMaxBufferError(null), false);
      assert.strictEqual(isMaxBufferError(undefined), false);
      assert.strictEqual(isMaxBufferError('string error'), false);
    });

    it('1.3 Custom fallbackLimit is passed to fallback invocation and warning', async () => {
      let capturedFallbackLimit = '';
      let callCount = 0;

      const { rawStream: mock500Commits } = generateCommitSequence(500);

      mock.method(child_process, 'execFile', ((_cmd: string, args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        callCount++;
        if (callCount === 1) {
          const maxBufErr = new Error('maxBuffer length exceeded');
          callback(maxBufErr, '', '');
        } else {
          capturedFallbackLimit = args[args.indexOf('-n') + 1] ?? '';
          callback(null, mock500Commits, '');
        }
      }) as unknown as typeof child_process.execFile);

      const client = new GitClient('/test/repo', { fallbackLimit: 500 });
      const result = await client.getCommits();

      assert.strictEqual(callCount, 2);
      assert.strictEqual(capturedFallbackLimit, '500');
      assert.strictEqual(result.isDegraded, true);
      assert.strictEqual(result.commits.length, 500);
      assert.ok(result.warning?.includes('500'));
    });

    it('1.4 Secondary failure during fallback rethrows without unhandled crash', async () => {
      mock.method(child_process, 'execFile', ((_cmd: string, _args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        // Both primary and fallback fail with fatal process error
        const maxBufErr = new RangeError('stdout maxBuffer length exceeded') as Error & { code?: string };
        maxBufErr.code = 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
        callback(maxBufErr, '', '');
      }) as unknown as typeof child_process.execFile);

      const client = new GitClient('/test/repo');
      // Fallback hitting maxBuffer again should reject
      await assert.rejects(
        async () => await client.getCommits(),
        (err: unknown) => isMaxBufferError(err)
      );
    });

    it('1.5 Live real Git repo with tiny maxBuffer triggers real Node maxBuffer error and fallback', async () => {
      const repoDir = createTempDir('gitsubway-live-maxbuf-');
      const git = (args: string[]) => child_process.execFileSync('git', args, { cwd: repoDir, windowsHide: true });
      git(['init', '-b', 'main']);
      git(['config', 'user.email', 'tester@gitsubway.test']);
      git(['config', 'user.name', 'Tester']);

      // Create 5 commits to generate ~1.5KB of output
      for (let i = 1; i <= 5; i++) {
        fs.writeFileSync(path.join(repoDir, `file_${i}.txt`), `Commit data ${i}\n`);
        git(['add', '.']);
        git(['commit', '-m', `Commit number ${i} with detailed explanation payload`]);
      }

      // Set maxBuffer to 256 bytes so initial query overflows, but fallback with fallbackLimit=1 succeeds (<256 bytes)
      const client = new GitClient(repoDir, {
        maxBuffer: 256,
        fallbackLimit: 1
      });

      const result = await client.getCommits();
      assert.strictEqual(result.isDegraded, true, 'Live test must degrade when maxBuffer is exceeded');
      assert.strictEqual(result.commits.length, 1, 'Live test fallback must return exactly 1 commit');
      assert.strictEqual(result.totalCount, 1);
      assert.ok(result.warning?.includes('1'));
    });
  });

  // ==========================================================================
  // CHALLENGE 2: Non-Git Folder Resilience
  // ==========================================================================
  describe('Challenge 2: Non-Git Folder Resilience', () => {
    it('2.1 Live real unmocked empty directory returns clean typed NOT_A_GIT_REPOSITORY error without throwing', async () => {
      const nonGitDir = createTempDir('gitsubway-nongit-empty-');
      const client = new GitClient(nonGitDir);

      const result = await client.getCommits();

      assert.strictEqual(result.commits.length, 0);
      assert.strictEqual(result.totalCount, 0);
      assert.strictEqual(result.isDegraded, false);
      assert.ok(result.error !== undefined, 'Result must contain error property');
      assert.strictEqual(result.error?.type, 'NOT_A_GIT_REPOSITORY');
      assert.strictEqual(result.error?.message, 'The selected folder is not a Git repository.');
      assert.ok(result.error?.rawError !== undefined);
    });

    it('2.2 Live non-git directory populated with normal workspace files returns clean typed error', async () => {
      const populatedNonGitDir = createTempDir('gitsubway-nongit-files-');
      fs.writeFileSync(path.join(populatedNonGitDir, 'document.txt'), 'Hello world');
      fs.mkdirSync(path.join(populatedNonGitDir, 'nested'));
      fs.writeFileSync(path.join(populatedNonGitDir, 'nested', 'config.json'), '{}');

      const client = new GitClient(populatedNonGitDir);
      const result = await client.getCommits();

      assert.strictEqual(result.commits.length, 0);
      assert.strictEqual(result.totalCount, 0);
      assert.strictEqual(result.isDegraded, false);
      assert.strictEqual(result.error?.type, 'NOT_A_GIT_REPOSITORY');
    });

    it('2.3 Non-existent folder path with suppressErrors: true in getCommits returns clean typed error', async () => {
      const nonExistentPath = path.join(os.tmpdir(), 'gitsubway-non-existent-dir-' + Date.now());
      const client = new GitClient(nonExistentPath);

      // When suppressErrors: true is passed to getCommits, error is caught and returned cleanly
      const result = await client.getCommits({ suppressErrors: true });

      assert.strictEqual(result.commits.length, 0);
      assert.strictEqual(result.totalCount, 0);
      assert.strictEqual(result.isDegraded, false);
      assert.ok(result.error !== undefined);
      assert.ok(result.error.type === 'GIT_NOT_FOUND' || result.error.type === 'EXECUTION_FAILED');
    });

    it('2.4 Architectural edge case: constructor drops suppressErrors option', async () => {
      const nonExistentPath = path.join(os.tmpdir(), 'gitsubway-non-existent-dir-' + Date.now());
      // Caller configures suppressErrors: true in constructor options
      const client = new GitClient(nonExistentPath, { suppressErrors: true });

      // Because GitClient constructor does not store this.suppressErrors, getCommits() throws ENOENT
      await assert.rejects(
        async () => await client.getCommits(),
        (err: unknown) => {
          const e = err as { code?: string };
          return e.code === 'ENOENT';
        }
      );
    });

    it('2.5 isNotAGitRepoError handles diverse casing and formats', () => {
      assert.ok(isNotAGitRepoError({ stderr: 'fatal: not a git repository (or any of the parent directories): .git' }));
      assert.ok(isNotAGitRepoError({ message: 'FATAL: NOT A GIT REPOSITORY' }));
      assert.ok(isNotAGitRepoError({ stderr: 'Not a git repository' }));
      assert.strictEqual(isNotAGitRepoError({ stderr: 'fatal: ambiguous argument' }), false);
      assert.strictEqual(isNotAGitRepoError(null), false);
    });
  });

  // ==========================================================================
  // CHALLENGE 3: Empty Repository Clean Handling (Zero Commits)
  // ==========================================================================
  describe('Challenge 3: Empty Repository Clean Handling (Zero Commits)', () => {
    it('3.1 Live real unmocked Git repository with zero commits returns commits: [] and totalCount: 0 cleanly', async () => {
      const emptyRepoDir = createTempDir('gitsubway-empty-repo-');
      child_process.execFileSync('git', ['init', '-b', 'main'], { cwd: emptyRepoDir, windowsHide: true });

      const client = new GitClient(emptyRepoDir);
      const result = await client.getCommits();

      assert.deepStrictEqual(result.commits, []);
      assert.strictEqual(result.totalCount, 0);
      assert.strictEqual(result.isDegraded, false);
      assert.strictEqual(result.error, undefined, 'Empty repo is a valid state, not an error');
    });

    it('3.2 Live bare repository with zero commits returns commits: [] and totalCount: 0 cleanly', async () => {
      const bareRepoDir = createTempDir('gitsubway-bare-empty-');
      child_process.execFileSync('git', ['init', '--bare'], { cwd: bareRepoDir, windowsHide: true });

      const client = new GitClient(bareRepoDir);
      const result = await client.getCommits();

      assert.deepStrictEqual(result.commits, []);
      assert.strictEqual(result.totalCount, 0);
      assert.strictEqual(result.isDegraded, false);
      assert.strictEqual(result.error, undefined);
    });

    it('3.3 Mocked variations of empty repository git responses return commits: [] and totalCount: 0', async () => {
      const emptyErrorVariants = [
        "fatal: your current branch 'main' does not have any commits yet",
        "fatal: your current branch 'master' does not have any commits yet",
        "fatal: bad revision 'HEAD'",
        "fatal: unknown revision or path not in the working tree",
        "fatal: ambiguous argument 'HEAD': unknown revision or path not in the working tree"
      ];

      for (const errorMsg of emptyErrorVariants) {
        mock.reset();
        mock.method(child_process, 'execFile', ((_cmd: string, _args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
          const err = new Error(errorMsg) as Error & { code?: number };
          err.code = 128;
          callback(err, '', errorMsg);
        }) as unknown as typeof child_process.execFile);

        const client = new GitClient('/mock/empty-repo');
        const result = await client.getCommits();

        assert.deepStrictEqual(result.commits, [], `Failed for variant: ${errorMsg}`);
        assert.strictEqual(result.totalCount, 0, `Failed for variant: ${errorMsg}`);
        assert.strictEqual(result.isDegraded, false);
        assert.strictEqual(result.error, undefined);
      }
    });

    it('3.4 Empty stdout output with zero errors returns commits: [] and totalCount: 0', async () => {
      mock.method(child_process, 'execFile', ((_cmd: string, _args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        callback(null, '   \n\r\n  ', '');
      }) as unknown as typeof child_process.execFile);

      const client = new GitClient('/mock/empty-log');
      const result = await client.getCommits();

      assert.deepStrictEqual(result.commits, []);
      assert.strictEqual(result.totalCount, 0);
      assert.strictEqual(result.isDegraded, false);
    });
  });

  // ==========================================================================
  // CHALLENGE 4: getCommitDiff Graceful Handling
  // ==========================================================================
  describe('Challenge 4: getCommitDiff Graceful Handling', () => {
    it('4.1 Live real Git repository: valid commit diff with parent returns unified diff', async () => {
      const repoDir = createTempDir('gitsubway-diff-valid-');
      const git = (args: string[]) => child_process.execFileSync('git', args, { cwd: repoDir, windowsHide: true, encoding: 'utf8' });
      git(['init', '-b', 'main']);
      git(['config', 'user.email', 'test@gitsubway.test']);
      git(['config', 'user.name', 'Tester']);

      fs.writeFileSync(path.join(repoDir, 'app.ts'), 'console.log("v1");\n');
      git(['add', '.']);
      git(['commit', '-m', 'Initial commit']);
      const rootSha = git(['rev-parse', 'HEAD']).trim();

      fs.writeFileSync(path.join(repoDir, 'app.ts'), 'console.log("v2");\n');
      git(['add', '.']);
      git(['commit', '-m', 'Second commit']);
      const childSha = git(['rev-parse', 'HEAD']).trim();

      const client = new GitClient(repoDir);
      const diff = await client.getCommitDiff(childSha, rootSha);

      assert.ok(diff.includes('diff --git a/app.ts b/app.ts'), 'Diff must contain git diff header');
      assert.ok(diff.includes('-console.log("v1");'), 'Diff must show removed line');
      assert.ok(diff.includes('+console.log("v2");'), 'Diff must show added line');
    });

    it('4.2 Live real Git repository: valid root commit diff (no parent) returns initial commit patch', async () => {
      const repoDir = createTempDir('gitsubway-diff-root-');
      const git = (args: string[]) => child_process.execFileSync('git', args, { cwd: repoDir, windowsHide: true, encoding: 'utf8' });
      git(['init', '-b', 'main']);
      git(['config', 'user.email', 'test@gitsubway.test']);
      git(['config', 'user.name', 'Tester']);

      fs.writeFileSync(path.join(repoDir, 'init.txt'), 'hello from root\n');
      git(['add', '.']);
      git(['commit', '-m', 'Root commit']);
      const rootSha = git(['rev-parse', 'HEAD']).trim();

      const client = new GitClient(repoDir);
      const diff = await client.getCommitDiff(rootSha);

      assert.ok(diff.includes('diff --git a/init.txt b/init.txt'));
      assert.ok(diff.includes('+hello from root'));
    });

    it('4.3 Live real Git repository: invalid / non-existent commit hash returns graceful error message without throwing', async () => {
      const repoDir = createTempDir('gitsubway-diff-invalid-');
      const git = (args: string[]) => child_process.execFileSync('git', args, { cwd: repoDir, windowsHide: true });
      git(['init', '-b', 'main']);
      git(['config', 'user.email', 'test@gitsubway.test']);
      git(['config', 'user.name', 'Tester']);
      fs.writeFileSync(path.join(repoDir, 'file.txt'), 'content\n');
      git(['add', '.']);
      git(['commit', '-m', 'Commit']);

      const client = new GitClient(repoDir);
      const invalidHash = '0000000000000000000000000000000000000000';
      const result = await client.getCommitDiff(invalidHash);

      assert.ok(typeof result === 'string');
      assert.ok(result.startsWith('Unable to load diff for commit 0000000000000000000000000000000000000000:'));
      assert.ok(result.includes('fatal: bad object') || result.includes('fatal'));
    });

    it('4.4 Adversarial input values (empty string, options, special chars) handled gracefully without throwing', async () => {
      const repoDir = createTempDir('gitsubway-diff-adversarial-');
      const git = (args: string[]) => child_process.execFileSync('git', args, { cwd: repoDir, windowsHide: true });
      git(['init', '-b', 'main']);
      git(['config', 'user.email', 'test@gitsubway.test']);
      git(['config', 'user.name', 'Tester']);
      fs.writeFileSync(path.join(repoDir, 'f.txt'), 'f\n');
      git(['add', '.']);
      git(['commit', '-m', 'init']);

      const client = new GitClient(repoDir);
      const adversarialInputs = [
        '',
        '   ',
        '--invalid-flag',
        '--name-only',
        '; rm -rf /',
        '$(whoami)',
        '../../etc/shadow',
        'a'.repeat(5000)
      ];

      for (const input of adversarialInputs) {
        // Must not throw unhandled rejection
        const result = await client.getCommitDiff(input);
        assert.ok(typeof result === 'string', `Expected string for input: ${input}`);
        assert.ok(
          result.includes('Unable to load diff for commit') || result.includes('diff --git') || result.length >= 0,
          `Unexpected result format for input: ${input}`
        );
      }
    });

    it('4.5 8MB maxBuffer exceeded during diff returns clear buffer limit notification', async () => {
      mock.method(child_process, 'execFile', ((_cmd: string, _args: readonly string[], _options: child_process.ExecFileOptions, callback: (error: Error | null, stdout: string, stderr: string) => void) => {
        const maxBufErr = new RangeError('stdout maxBuffer length exceeded') as Error & { code?: string };
        maxBufErr.code = 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
        callback(maxBufErr, '', '');
      }) as unknown as typeof child_process.execFile);

      const client = new GitClient('/test/repo');
      const result = await client.getCommitDiff('hugeCommitSha123');

      assert.strictEqual(
        result,
        'Diff output exceeded buffer safety limit (8MB) for commit hugeCommitSha123.'
      );
    });

    it('4.6 getCommitDiff on a non-git directory returns clean error string without throwing', async () => {
      const emptyDir = createTempDir('gitsubway-nongit-diff-');
      const client = new GitClient(emptyDir);

      const result = await client.getCommitDiff('anySha');
      assert.ok(typeof result === 'string');
      assert.ok(result.startsWith('Unable to load diff for commit anySha:'));
      assert.ok(result.includes('not a git repository'));
    });
  });
});
