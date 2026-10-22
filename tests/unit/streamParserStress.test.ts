/**
 * GitSubway Milestone M2 Adversarial Stress Test Suite
 *
 * Authored by Challenger #1 (Empirical Challenger)
 *
 * Tests the Delimited Stream Parser under hostile and extreme conditions:
 * 1. Byte-by-byte chunking (1 byte/chunk) for 1,000 commits with multibyte emojis
 *    verifying 0 corruption and 0 replacement characters (\uFFFD).
 * 2. Extreme inputs: 20-parent octopus merge, 5,000-character multiline subject,
 *    quotes, backslashes, XML tags, and astral emojis.
 * 3. Delimiter collision resistance: raw \x1f (US) and \x1e (RS) embedded in subjects
 *    and stream bodies handled cleanly without throwing or crashing.
 * 4. High-throughput ingestion benchmark: parsing 5,000 commits in < 150ms.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  StreamParser,
  parseGitLogOutput,
  parseSingleCommitRecord,
  RECORD_SEPARATOR as RS,
  UNIT_SEPARATOR as US
} from '../../src/git/streamParser';
import type { RawCommit } from '../../src/git/gitTypes';
import { generateCommitSequence } from '../fixtures/gitFixtures';

describe('Adversarial StreamParser Stress & Resilience Suite', () => {

  // ==========================================================================
  // Challenge 1: Extreme Chunk Boundary Splitting (1 Byte per Chunk)
  // ==========================================================================
  describe('1. Chunk Boundary Splitting & Multibyte UTF-8 Integrity', () => {

    it('feeds 1,000 commits with emojis byte-by-byte with 0 corruption and 0 \\uFFFD', () => {
      // Generate 1,000 commits where every commit contains 4-byte astral plane emojis
      const { rawStream, expectedCommits } = generateCommitSequence(1000, {
        withEmojis: true,
        crlf: false
      });

      const fullBuffer = Buffer.from(rawStream, 'utf8');
      assert.ok(fullBuffer.length > 50000, `Buffer size should be realistic (actual: ${fullBuffer.length} bytes)`);

      const parser = new StreamParser();
      const parsedCommits: RawCommit[] = [];

      // Feed byte-by-byte: 1 byte per chunk
      for (let i = 0; i < fullBuffer.length; i++) {
        const singleByteChunk = fullBuffer.subarray(i, i + 1);
        const batch = parser.feed(singleByteChunk);
        if (batch.length > 0) {
          parsedCommits.push(...batch);
        }
      }

      // Flush any trailing record
      const trailing = parser.flush();
      if (trailing.length > 0) {
        parsedCommits.push(...trailing);
      }

      // 1. Verify exact count
      assert.strictEqual(
        parsedCommits.length,
        1000,
        `Expected exactly 1,000 parsed commits from byte-by-byte stream, got ${parsedCommits.length}`
      );

      // 2. Verify 0 replacement characters (\uFFFD) across all parsed fields
      let ufffdCount = 0;
      for (let i = 0; i < parsedCommits.length; i++) {
        const c = parsedCommits[i];
        if (
          c.shortHash.includes('\uFFFD') ||
          c.hash.includes('\uFFFD') ||
          c.authorName.includes('\uFFFD') ||
          c.relativeDate.includes('\uFFFD') ||
          c.subject.includes('\uFFFD') ||
          c.parentHashes.some(p => p.includes('\uFFFD')) ||
          c.refs.some(r => r.includes('\uFFFD'))
        ) {
          ufffdCount++;
        }
      }
      assert.strictEqual(
        ufffdCount,
        0,
        `Found ${ufffdCount} commits containing \\uFFFD replacement characters!`
      );

      // 3. Verify 0 corruption: deep equality against expected commits
      for (let i = 0; i < 1000; i++) {
        assert.deepStrictEqual(
          parsedCommits[i],
          expectedCommits[i],
          `Mismatch at commit index ${i}`
        );
      }
    });

    it('feeds complex multi-emoji strings with ZWJ sequences 1 byte at a time without corruption', () => {
      // 👩‍👩‍👧‍👦 (family: woman, woman, girl, boy) uses ZWJ sequences and multiple 4-byte code points
      const complexSubject = 'fix: multi-person emoji 👩‍👩‍👧‍👦 and flags 🏁 🇯🇵 🇺🇸 and metro 🚇';
      const record = [
        'c123456',
        'c1234567890abcdef1234567890abcdef1234567',
        'p1234567890abcdef1234567890abcdef1234567',
        'Emoji 👩‍💻 Dev',
        '10 seconds ago',
        ' (HEAD -> main, tag: v1.0.0-🚀)',
        complexSubject
      ].join(US) + RS + '\n';

      const buf = Buffer.from(record, 'utf8');
      const parser = new StreamParser();
      const results: RawCommit[] = [];

      for (let i = 0; i < buf.length; i++) {
        results.push(...parser.feed(buf.subarray(i, i + 1)));
      }
      results.push(...parser.flush());

      assert.strictEqual(results.length, 1);
      assert.strictEqual(results[0].subject, complexSubject);
      assert.strictEqual(results[0].authorName, 'Emoji 👩‍💻 Dev');
      assert.ok(!results[0].subject.includes('\uFFFD'));
      assert.ok(!results[0].authorName.includes('\uFFFD'));
    });
  });

  // ==========================================================================
  // Challenge 2: Extreme Inputs (20 Parents, 5000-char Subject, Quotes, XML)
  // ==========================================================================
  describe('2. Extreme Inputs (Octopus Merge, Huge Multiline Subjects, Special Chars)', () => {

    it('accurately parses an octopus merge commit with 20 parents', () => {
      const parentHashes: string[] = [];
      for (let i = 0; i < 20; i++) {
        parentHashes.push(`parent${String(i).padStart(4, '0')}4567890abcdef1234567890abcd`);
      }

      const rawParents = parentHashes.join(' ');
      const rawRecord = [
        'oct20p0',
        'oct20p01234567890abcdef1234567890abcdef12',
        rawParents,
        'Mega Octopus Merger',
        '5 minutes ago',
        ' (HEAD -> main)',
        'Merge 20 disparate feature branches in one epic octopus commit'
      ].join(US) + RS + '\n';

      const commits = parseGitLogOutput(rawRecord);
      assert.strictEqual(commits.length, 1);
      assert.strictEqual(commits[0].parentHashes.length, 20);
      assert.deepStrictEqual(commits[0].parentHashes, parentHashes);
      assert.strictEqual(commits[0].shortHash, 'oct20p0');
      assert.strictEqual(commits[0].authorName, 'Mega Octopus Merger');
    });

    it('accurately parses a commit with a 5,000-character multiline subject', () => {
      // Build a 5,000-character multiline commit subject
      const header = 'feat(huge): gigantic commit message with exhaustive changelog\n\n';
      const paragraph = 'This is an extensive paragraph discussing design decisions, tradeoffs, and system implications.\n';
      let body = header;
      while (body.length < 5000) {
        body += paragraph;
      }
      // Truncate or pad to exactly 5,000 characters
      const exact5000Subject = body.slice(0, 5000);
      assert.strictEqual(exact5000Subject.length, 5000);

      const rawRecord = [
        'big5000',
        'big50001234567890abcdef1234567890abcdef12',
        'prev1234567890abcdef1234567890abcdef1234',
        'Prolific Writer',
        '1 day ago',
        '',
        exact5000Subject
      ].join(US) + RS + '\n';

      const commits = parseGitLogOutput(rawRecord);
      assert.strictEqual(commits.length, 1);
      assert.strictEqual(commits[0].subject.length, 5000);
      assert.strictEqual(commits[0].subject, exact5000Subject);
      assert.strictEqual(commits[0].shortHash, 'big5000');
      assert.ok(commits[0].subject.startsWith('feat(huge): gigantic commit'));
    });

    it('accurately parses commits with quotes, backslashes, XML/HTML, shell expansion, and emojis', () => {
      const hostileSubject =
        'fix(security): handle "double", \'single\', `backticks`, <script>alert("xss")</script>, ' +
        '<xml attr="val"><node>text</node></xml>, \\backslashes\\ and \\\\double\\\\, ' +
        '$VAR ${FOO} $(rm -rf /) `whoami` & && | || ; ;; \t\t tabs and 🚀🚇🔥 emojis!';

      const hostileAuthor = 'Bobby "Little" Tables <bobby@example.com> 💉';
      const hostileRefs = ' (HEAD -> main, "quotes-in-ref", tag: <v1.0.0>, origin/feature/\\slashes\\)';

      const rawRecord = [
        'h0st1le',
        'h0st1le1234567890abcdef1234567890abcdef12',
        'parent0001234567890abcdef1234567890abcdef',
        hostileAuthor,
        '3 hours ago',
        hostileRefs,
        hostileSubject
      ].join(US) + RS + '\n';

      const commits = parseGitLogOutput(rawRecord);
      assert.strictEqual(commits.length, 1);
      assert.strictEqual(commits[0].shortHash, 'h0st1le');
      assert.strictEqual(commits[0].authorName, hostileAuthor);
      assert.strictEqual(commits[0].subject, hostileSubject);
      assert.deepStrictEqual(commits[0].refs, [
        'HEAD -> main',
        '"quotes-in-ref"',
        'tag: <v1.0.0>',
        'origin/feature/\\slashes\\'
      ]);
    });
  });

  // ==========================================================================
  // Challenge 3: Delimiter Collisions (\x1f and \x1e)
  // ==========================================================================
  describe('3. Delimiter Collisions Handling (\\x1f US and \\x1e RS)', () => {

    it('handles commit subjects containing raw \\x1f (Unit Separator) cleanly without throwing or crashing', () => {
      // Subject containing internal Unit Separator characters
      const subjectWithUS = `feat: segment1${US}segment2${US}segment3 with details`;

      const rawRecord = [
        'col0001',
        'col0001234567890abcdef1234567890abcdef12',
        'parent001',
        'Delimiter Tester',
        'Just now',
        ' (main)',
        subjectWithUS
      ].join(US) + RS + '\n';

      // Must execute cleanly without unhandled exceptions
      assert.doesNotThrow(() => {
        const commits = parseGitLogOutput(rawRecord);
        assert.strictEqual(commits.length, 1);
        assert.strictEqual(commits[0].shortHash, 'col0001');
        // Unit separators inside subject must be preserved by re-joining
        assert.strictEqual(commits[0].subject, subjectWithUS);
      });
    });

    it('handles streams containing raw \\x1e (Record Separator) in subject cleanly without throwing or crashing', () => {
      // If a commit subject accidentally contains \x1e, the stream parser will encounter
      // an extra record boundary. It must NOT throw, crash, or corrupt the parser state.
      const rawRecordWithInjectedRS =
        `col0002${US}col0002234567890abcdef1234567890abcdef12${US}p1${US}Dev${US}1m${US}${US}before${RS}after${RS}\n` +
        `col0003${US}col0003234567890abcdef1234567890abcdef12${US}p2${US}Dev${US}2m${US}${US}normal commit${RS}\n`;

      assert.doesNotThrow(() => {
        const commits = parseGitLogOutput(rawRecordWithInjectedRS);
        // col0002 has shortHash and hash; the injected \x1e splits it.
        // 'after' slice has no hash so parseSingleCommitRecord returns null.
        // col0003 parses normally as a subsequent commit.
        assert.ok(Array.isArray(commits));
        assert.ok(commits.length >= 1);
        const col3 = commits.find(c => c.shortHash === 'col0003');
        assert.ok(col3, 'Subsequent commit col0003 must parse successfully');
        assert.strictEqual(col3.subject, 'normal commit');
      });
    });

    it('handles consecutive delimiters (RS RS RS and US US US) without throwing', () => {
      const hostileDelimiters = `${RS}${RS}${RS}${US}${US}${US}${RS}` +
        `valid01${US}valid011234567890abcdef1234567890abcdef12${US}${US}Author${US}Date${US}${US}Subject${RS}` +
        `${RS}${US}${RS}`;

      assert.doesNotThrow(() => {
        const commits = parseGitLogOutput(hostileDelimiters);
        assert.strictEqual(commits.length, 1);
        assert.strictEqual(commits[0].shortHash, 'valid01');
      });
    });

    it('handles parseSingleCommitRecord on invalid / malformed input without throwing', () => {
      const inputs = [
        '',
        '   ',
        '\r\n\r\n',
        `${US}${US}${US}${US}${US}${US}${US}`,
        `${US}`,
        'just some random text without delimiters',
        `shortHashOnly`,
        `\x00\x01\x02\x03\x04\x05\x06\x07`,
        `hash1${US}hash2${US}p1${US}author${US}date${US}refs${US}subject${US}extra1${US}extra2`
      ];

      for (const input of inputs) {
        assert.doesNotThrow(() => {
          const res = parseSingleCommitRecord(input);
          // Either null (if no valid hash) or a valid RawCommit
          if (res !== null) {
            assert.strictEqual(typeof res.shortHash, 'string');
            assert.strictEqual(typeof res.hash, 'string');
            assert.ok(Array.isArray(res.parentHashes));
            assert.ok(Array.isArray(res.refs));
          }
        });
      }
    });
  });

  // ==========================================================================
  // Challenge 4: High-Throughput Ingestion Benchmark (5,000 commits < 150ms)
  // ==========================================================================
  describe('4. Ingestion Throughput Benchmark (5,000 Commits < 150ms)', () => {

    it('benchmarks parsing 5,000 commits and verifies it completes in < 150ms', () => {
      const COMMIT_COUNT = 5000;
      const { rawStream, expectedCommits } = generateCommitSequence(COMMIT_COUNT, {
        withEmojis: true,
        crlf: false
      });

      const buffer = Buffer.from(rawStream, 'utf8');

      // Warm-up pass to ensure JIT compiler optimizations are applied
      const warmupResult = parseGitLogOutput(buffer);
      assert.strictEqual(warmupResult.length, COMMIT_COUNT);

      // Timed execution pass
      const start = performance.now();
      const results = parseGitLogOutput(buffer);
      const elapsedMs = performance.now() - start;

      // Correctness assertions
      assert.strictEqual(results.length, COMMIT_COUNT);
      assert.strictEqual(results[0].shortHash, expectedCommits[0].shortHash);
      assert.strictEqual(results[COMMIT_COUNT - 1].shortHash, expectedCommits[COMMIT_COUNT - 1].shortHash);

      // Throughput KPI assertion: < 150ms
      console.log(`\n  [Adversarial Benchmark] Ingested 5,000 commits in ${elapsedMs.toFixed(2)} ms (${(COMMIT_COUNT / (elapsedMs / 1000)).toFixed(0)} commits/sec)`);
      assert.ok(
        elapsedMs < 150,
        `Ingestion throughput violated budget: took ${elapsedMs.toFixed(2)}ms (budget: < 150ms)`
      );
    });

    it('benchmarks streaming feed in 64KB chunks for 5,000 commits in < 150ms', () => {
      const COMMIT_COUNT = 5000;
      const { rawStream } = generateCommitSequence(COMMIT_COUNT, {
        withEmojis: true
      });
      const buffer = Buffer.from(rawStream, 'utf8');

      // Chunk into 64KB chunks (standard Node.js child_process stdout chunk size)
      const CHUNK_SIZE = 64 * 1024;
      const chunks: Buffer[] = [];
      for (let offset = 0; offset < buffer.length; offset += CHUNK_SIZE) {
        chunks.push(buffer.subarray(offset, Math.min(offset + CHUNK_SIZE, buffer.length)));
      }

      // Warmup
      const warmupParser = new StreamParser();
      for (const ch of chunks) {
        warmupParser.feed(ch);
      }
      warmupParser.flush();

      // Timed streaming pass
      const parser = new StreamParser();
      const collected: RawCommit[] = [];

      const start = performance.now();
      for (const ch of chunks) {
        const batch = parser.feed(ch);
        if (batch.length > 0) {
          collected.push(...batch);
        }
      }
      const trailing = parser.flush();
      if (trailing.length > 0) {
        collected.push(...trailing);
      }
      const elapsedMs = performance.now() - start;

      assert.strictEqual(collected.length, COMMIT_COUNT);
      console.log(`  [Adversarial Benchmark] 64KB chunked streaming of 5,000 commits in ${elapsedMs.toFixed(2)} ms`);
      assert.ok(
        elapsedMs < 150,
        `Streaming throughput violated budget: took ${elapsedMs.toFixed(2)}ms (budget: < 150ms)`
      );
    });
  });
});
