/**
 * GitSubway Milestone M2 Stream Parser Unit Test Suite
 *
 * Verifies ASCII Record/Unit Separators (\x1e / \x1f), Windows CRLF cleanup,
 * UTF-8 StringDecoder multibyte integrity, chunk boundary buffering,
 * and high-performance ingestion (<50ms for 1,000 commits).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { StreamParser, parseGitLogOutput } from '../../src/git/streamParser';
import {
  RS,
  US,
  RAW_SINGLE_COMMIT_STREAM,
  EXPECTED_SINGLE_COMMIT,
  RAW_EMOJI_COMMIT_STREAM,
  EXPECTED_EMOJI_COMMIT,
  RAW_QUOTES_SPECIAL_CHARS_STREAM,
  EXPECTED_QUOTES_SPECIAL_CHARS_COMMIT,
  RAW_MULTILINE_STREAM,
  EXPECTED_MULTILINE_COMMIT,
  RAW_ROOT_COMMIT_STREAM,
  EXPECTED_ROOT_COMMIT,
  RAW_OCTOPUS_MERGE_STREAM,
  EXPECTED_OCTOPUS_MERGE_COMMIT,
  RAW_COMPLEX_REFS_STREAM,
  EXPECTED_COMPLEX_REFS_COMMIT,
  RAW_EMPTY_REFS_STREAM,
  RAW_WINDOWS_CRLF_STREAM,
  RAW_CONSECUTIVE_DELIMITERS_STREAM,
  RAW_100_COMMITS_STREAM,
  EXPECTED_100_COMMITS,
  RAW_COMPLEX_DAG_STREAM,
  EXPECTED_COMPLEX_DAG_COMMITS,
  chunkStream,
  chunkStreamRandom,
  generateCommitSequence
} from '../fixtures/gitFixtures';

describe('StreamParser & Delimited Protocol Suite', () => {

  // ==========================================================================
  // Suite 1: Delimiter Separation & Basic Record Ingestion
  // ==========================================================================
  describe('1. Delimiter Separation & Record Extraction', () => {
    it('parses a single valid commit record terminating with RS', () => {
      const parser = new StreamParser();
      const commits = parser.feed(Buffer.from(RAW_SINGLE_COMMIT_STREAM));
      assert.strictEqual(commits.length, 1);
      assert.deepStrictEqual(commits[0], EXPECTED_SINGLE_COMMIT);
    });

    it('returns empty array when stream is empty or whitespace-only', () => {
      const parser = new StreamParser();
      assert.deepStrictEqual(parser.feed(Buffer.from('')), []);
      assert.deepStrictEqual(parser.feed(Buffer.from('   \n\r\t  ')), []);
      assert.deepStrictEqual(parser.flush(), []);
    });

    it('ignores consecutive delimiters (RS RS) without creating ghost commits', () => {
      const parser = new StreamParser();
      const commits = parser.feed(Buffer.from(RAW_CONSECUTIVE_DELIMITERS_STREAM));
      assert.strictEqual(commits.length, 1);
      assert.deepStrictEqual(commits[0], EXPECTED_SINGLE_COMMIT);
    });

    it('parses stream ending without trailing newline after RS', () => {
      const rawWithoutNewline = RAW_SINGLE_COMMIT_STREAM.replace(/\n$/, '');
      const commits = parseGitLogOutput(rawWithoutNewline);
      assert.strictEqual(commits.length, 1);
      assert.deepStrictEqual(commits[0], EXPECTED_SINGLE_COMMIT);
    });
  });

  // ==========================================================================
  // Suite 2: Windows Newline & Whitespace Sanitation
  // ==========================================================================
  describe('2. Windows Newline & Whitespace Sanitation', () => {
    it('sanitizes Windows CRLF (\\r\\n) separating records', () => {
      const parser = new StreamParser();
      const commits = parser.feed(Buffer.from(RAW_WINDOWS_CRLF_STREAM));
      assert.strictEqual(commits.length, 2);
      assert.strictEqual(commits[0].shortHash, 'win001');
      assert.strictEqual(commits[0].subject, 'win 1');
      assert.strictEqual(commits[1].shortHash, 'win002');
      assert.strictEqual(commits[1].subject, 'win 2');
    });

    it('trims leading/trailing whitespace around records while preserving subject spaces', () => {
      const raw = `  \r\n\t  ${RAW_SINGLE_COMMIT_STREAM}  \r\n  `;
      const commits = parseGitLogOutput(raw);
      assert.strictEqual(commits.length, 1);
      assert.strictEqual(commits[0].subject, EXPECTED_SINGLE_COMMIT.subject);
    });
  });

  // ==========================================================================
  // Suite 3: 7-Field Extraction & Normalization
  // ==========================================================================
  describe('3. Field Extraction & Normalization', () => {
    it('accurately normalizes all 7 fields of RawCommit', () => {
      const commit = parseGitLogOutput(RAW_SINGLE_COMMIT_STREAM)[0];
      assert.strictEqual(typeof commit.shortHash, 'string');
      assert.strictEqual(typeof commit.hash, 'string');
      assert.ok(Array.isArray(commit.parentHashes));
      assert.strictEqual(typeof commit.authorName, 'string');
      assert.strictEqual(typeof commit.relativeDate, 'string');
      assert.ok(Array.isArray(commit.refs));
      assert.strictEqual(typeof commit.subject, 'string');
      assert.strictEqual(commit.hash.length, 40);
    });

    it('falls back gracefully on truncated records missing fields', () => {
      // Record with only 3 fields: shortHash, hash, parents
      const partial = `short123${US}hash1234567890abcdef1234567890abcdef1234${US}p1${RS}`;
      const commits = parseGitLogOutput(partial);
      assert.strictEqual(commits.length, 1);
      assert.strictEqual(commits[0].shortHash, 'short123');
      assert.strictEqual(commits[0].hash, 'hash1234567890abcdef1234567890abcdef1234');
      assert.deepStrictEqual(commits[0].parentHashes, ['p1']);
      assert.strictEqual(commits[0].authorName, '');
      assert.strictEqual(commits[0].relativeDate, '');
      assert.deepStrictEqual(commits[0].refs, []);
      assert.strictEqual(commits[0].subject, '');
    });
  });

  // ==========================================================================
  // Suite 4: Parent Topology Extraction
  // ==========================================================================
  describe('4. Parent Topology Parsing', () => {
    it('parses root commit with zero parents as empty array []', () => {
      const commits = parseGitLogOutput(RAW_ROOT_COMMIT_STREAM);
      assert.strictEqual(commits.length, 1);
      assert.deepStrictEqual(commits[0], EXPECTED_ROOT_COMMIT);
      assert.strictEqual(commits[0].parentHashes.length, 0);
    });

    it('parses standard commit with single parent', () => {
      const commits = parseGitLogOutput(RAW_SINGLE_COMMIT_STREAM);
      assert.deepStrictEqual(commits[0].parentHashes, ['e4f5g6h']);
    });

    it('parses merge commit with 2 parents', () => {
      const raw = ['m01', 'm01hash', 'p1 p2', 'Dev', '1h ago', '', 'merge'].join(US) + RS;
      const commits = parseGitLogOutput(raw);
      assert.deepStrictEqual(commits[0].parentHashes, ['p1', 'p2']);
    });

    it('parses octopus merge with 3+ parents', () => {
      const commits = parseGitLogOutput(RAW_OCTOPUS_MERGE_STREAM);
      assert.strictEqual(commits.length, 1);
      assert.deepStrictEqual(commits[0], EXPECTED_OCTOPUS_MERGE_COMMIT);
      assert.strictEqual(commits[0].parentHashes.length, 3);
    });

    it('normalizes irregular whitespace between parent hashes', () => {
      const raw = ['m02', 'm02hash', 'p1   p2 \t  p3', 'Dev', '1h ago', '', 'merge'].join(US) + RS;
      const commits = parseGitLogOutput(raw);
      assert.deepStrictEqual(commits[0].parentHashes, ['p1', 'p2', 'p3']);
    });
  });

  // ==========================================================================
  // Suite 5: Ref Decoration Normalization
  // ==========================================================================
  describe('5. Ref Decoration Normalization', () => {
    it('cleans enclosing parentheses and splits multiple comma-separated refs', () => {
      const commits = parseGitLogOutput(RAW_COMPLEX_REFS_STREAM);
      assert.deepStrictEqual(commits[0].refs, EXPECTED_COMPLEX_REFS_COMMIT.refs);
    });

    it('handles empty decorations (" ()" and "") returning empty array []', () => {
      const commitsEmptyParens = parseGitLogOutput(RAW_EMPTY_REFS_STREAM);
      assert.deepStrictEqual(commitsEmptyParens[0].refs, []);

      const rawBlank = ['h1', 'h1full', 'p1', 'Dev', '1h', '', 'blank refs'].join(US) + RS;
      const commitsBlank = parseGitLogOutput(rawBlank);
      assert.deepStrictEqual(commitsBlank[0].refs, []);
    });

    it('trims leading/trailing whitespace from each individual ref token', () => {
      const raw = ['h2', 'h2full', 'p1', 'Dev', '1h', ' (  HEAD -> main ,   tag: v1.0  , origin/dev  )', 'subject'].join(US) + RS;
      const commits = parseGitLogOutput(raw);
      assert.deepStrictEqual(commits[0].refs, ['HEAD -> main', 'tag: v1.0', 'origin/dev']);
    });
  });

  // ==========================================================================
  // Suite 6: Character Encoding & Tricky Text
  // ==========================================================================
  describe('6. Character Encoding & Tricky Text', () => {
    it('preserves emojis and international UTF-8 characters without corruption', () => {
      const commits = parseGitLogOutput(RAW_EMOJI_COMMIT_STREAM);
      assert.strictEqual(commits.length, 1);
      assert.deepStrictEqual(commits[0], EXPECTED_EMOJI_COMMIT);
      assert.ok(commits[0].subject.includes('🚀'));
      assert.ok(commits[0].subject.includes('東京'));
      assert.ok(commits[0].authorName.includes('⚡'));
    });

    it('preserves quotes, XML/HTML brackets, and shell special characters', () => {
      const commits = parseGitLogOutput(RAW_QUOTES_SPECIAL_CHARS_STREAM);
      assert.deepStrictEqual(commits[0], EXPECTED_QUOTES_SPECIAL_CHARS_COMMIT);
      assert.ok(commits[0].subject.includes('"double"'));
      assert.ok(commits[0].subject.includes('\'single\''));
      assert.ok(commits[0].subject.includes('`backticks`'));
      assert.ok(commits[0].subject.includes('<xml>'));
      assert.ok(commits[0].subject.includes('\\backslashes\\'));
    });

    it('preserves multiline subject strings containing \\n and \\r\\n', () => {
      const commits = parseGitLogOutput(RAW_MULTILINE_STREAM);
      assert.deepStrictEqual(commits[0], EXPECTED_MULTILINE_COMMIT);
      assert.ok(commits[0].subject.includes('\n\nSecond paragraph'));
    });
  });

  // ==========================================================================
  // Suite 7: Streaming Chunk Buffering & StringDecoder Boundary Reassembly
  // ==========================================================================
  describe('7. Streaming Chunk Buffering & Boundary Reassembly', () => {
    it('reconstructs complete commits when fed in 1-byte chunks (extreme fragmentation)', () => {
      const parser = new StreamParser();
      const chunks = chunkStream(RAW_SINGLE_COMMIT_STREAM, 1);
      const collected: typeof EXPECTED_SINGLE_COMMIT[] = [];

      for (const chunk of chunks) {
        const batch = parser.feed(chunk);
        collected.push(...batch);
      }
      collected.push(...parser.flush());

      assert.strictEqual(collected.length, 1);
      assert.deepStrictEqual(collected[0], EXPECTED_SINGLE_COMMIT);
    });

    it('does not emit commit until RS delimiter is encountered', () => {
      const parser = new StreamParser();
      const fullBuf = Buffer.from(RAW_SINGLE_COMMIT_STREAM, 'utf8');
      const rsPos = fullBuf.indexOf(Buffer.from(RS));

      // Feed everything right before RS
      const part1 = fullBuf.subarray(0, rsPos);
      const emitted1 = parser.feed(part1);
      assert.strictEqual(emitted1.length, 0, 'Must not emit partial commit before RS');

      // Feed the RS and remainder
      const part2 = fullBuf.subarray(rsPos);
      const emitted2 = parser.feed(part2);
      assert.strictEqual(emitted2.length, 1, 'Must emit commit upon receiving RS');
      assert.deepStrictEqual(emitted2[0], EXPECTED_SINGLE_COMMIT);
    });

    it('handles chunk boundary split precisely across US (\\x1f)', () => {
      const parser = new StreamParser();
      const fullBuf = Buffer.from(RAW_SINGLE_COMMIT_STREAM, 'utf8');
      const usPos = fullBuf.indexOf(Buffer.from(US));

      // Slice precisely at the first US
      const c1 = fullBuf.subarray(0, usPos);
      const c2 = fullBuf.subarray(usPos);

      const commits = [...parser.feed(c1), ...parser.feed(c2), ...parser.flush()];
      assert.strictEqual(commits.length, 1);
      assert.deepStrictEqual(commits[0], EXPECTED_SINGLE_COMMIT);
    });

    it('CRITICAL: prevents multibyte corruption when UTF-8 4-byte emoji is sliced across chunks', () => {
      const parser = new StreamParser();
      const fullBuf = Buffer.from(RAW_EMOJI_COMMIT_STREAM, 'utf8');

      // Locate rocket emoji bytes: [0xF0, 0x9F, 0x9A, 0x80]
      const rocketIdx = fullBuf.indexOf(Buffer.from('🚀', 'utf8'));
      assert.ok(rocketIdx > 0, 'Rocket emoji must exist in stream');

      // Cut exactly between byte 1 and byte 2 of the 4-byte sequence
      const chunk1 = fullBuf.subarray(0, rocketIdx + 2);
      const chunk2 = fullBuf.subarray(rocketIdx + 2);

      const result = [...parser.feed(chunk1), ...parser.feed(chunk2), ...parser.flush()];
      assert.strictEqual(result.length, 1);
      assert.deepStrictEqual(result[0], EXPECTED_EMOJI_COMMIT);
      assert.ok(!result[0].subject.includes('\uFFFD'), 'Must not contain UTF-8 replacement character \uFFFD');
      assert.ok(result[0].subject.includes('🚀'), 'Rocket emoji must be decoded intact');
    });

    it('processes arbitrary random chunk sizes identically to batch parse', () => {
      const parser = new StreamParser();
      const chunks = chunkStreamRandom(RAW_100_COMMITS_STREAM, 7, 53, 999);
      const streamedCommits: typeof EXPECTED_100_COMMITS[0][] = [];

      for (const chunk of chunks) {
        streamedCommits.push(...parser.feed(chunk));
      }
      streamedCommits.push(...parser.flush());

      assert.strictEqual(streamedCommits.length, 100);
      assert.deepStrictEqual(streamedCommits, EXPECTED_100_COMMITS);
    });

    it('flush() emits any remaining non-delimited trailing commit', () => {
      const parser = new StreamParser();
      // Record without trailing RS
      const rawNoRs = RAW_SINGLE_COMMIT_STREAM.replace(new RegExp(`${RS}[\\s\\S]*$`), '');
      const emittedFeed = parser.feed(Buffer.from(rawNoRs));
      assert.strictEqual(emittedFeed.length, 0);

      const emittedFlush = parser.flush();
      assert.strictEqual(emittedFlush.length, 1);
      assert.deepStrictEqual(emittedFlush[0], EXPECTED_SINGLE_COMMIT);
    });
  });

  // ==========================================================================
  // Suite 8: Large DAG & Batch Parsing
  // ==========================================================================
  describe('8. Large DAG & Batch Parsing', () => {
    it('accurately parses 100-commit linear sequence in single batch call', () => {
      const commits = parseGitLogOutput(RAW_100_COMMITS_STREAM);
      assert.strictEqual(commits.length, 100);
      assert.deepStrictEqual(commits, EXPECTED_100_COMMITS);
    });

    it('accurately parses complex DAG with forks, merges, octopuses, and stashes', () => {
      const commits = parseGitLogOutput(RAW_COMPLEX_DAG_STREAM);
      assert.strictEqual(commits.length, 10);
      assert.deepStrictEqual(commits, EXPECTED_COMPLEX_DAG_COMMITS);

      // Verify specific topological node characteristics
      const octopus = commits.find((c) => c.shortHash === 'moct001')!;
      assert.strictEqual(octopus.parentHashes.length, 3);

      const root = commits.find((c) => c.shortHash === 'c000000')!;
      assert.strictEqual(root.parentHashes.length, 0);

      const stash = commits.find((c) => c.shortHash === 'stash01')!;
      assert.ok(stash.refs.includes('refs/stash'));
    });
  });

  // ==========================================================================
  // Suite 9: Performance Benchmark (<50ms for 1,000 commits)
  // ==========================================================================
  describe('9. Execution Performance Benchmark', () => {
    it('parses 1,000 commits in under 50ms (PRD KPI budget)', () => {
      const { rawStream, expectedCommits } = generateCommitSequence(1000, { withEmojis: true });
      const rawBuf = Buffer.from(rawStream, 'utf8');

      // Warm-up pass
      parseGitLogOutput(rawBuf);

      // Benchmark pass
      const start = performance.now();
      const parsed = parseGitLogOutput(rawBuf);
      const elapsed = performance.now() - start;

      assert.strictEqual(parsed.length, 1000);
      assert.deepStrictEqual(parsed[0], expectedCommits[0]);
      assert.deepStrictEqual(parsed[999], expectedCommits[999]);

      // Strict KPI budget assertion
      assert.ok(
        elapsed < 50,
        `Parser exceeded 50ms performance budget: took ${elapsed.toFixed(2)}ms for 1,000 commits`
      );
    });
  });
});
