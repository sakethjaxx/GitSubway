/**
 * GitSubway Milestone M2 Test Fixtures
 *
 * Provides deterministic raw ASCII delimiter streams (\x1e Record Separator,
 * \x1f Unit Separator), tricky edge-case vectors, and synthetic DAG generators.
 */

import type { RawCommit } from '../../src/git/gitTypes';

export const RS = '\x1e';
export const US = '\x1f';

// ============================================================================
// Helper Generator & Formatter
// ============================================================================

export interface CommitFormatInput {
  shortHash: string;
  hash: string;
  rawParents?: string;
  authorName: string;
  relativeDate: string;
  rawRefs?: string;
  subject: string;
}

/**
 * Formats commit fields into a standard Git raw record ending with RS.
 */
export function formatRawRecord(input: CommitFormatInput, trailingNewline: string = '\n'): string {
  const fields = [
    input.shortHash,
    input.hash,
    input.rawParents ?? '',
    input.authorName,
    input.relativeDate,
    input.rawRefs ?? '',
    input.subject
  ];
  return fields.join(US) + RS + trailingNewline;
}

// ============================================================================
// Fixture 1: Standard Single Commit
// ============================================================================

export const RAW_SINGLE_COMMIT_STREAM = [
  'a1b2c3d',
  'a1b2c3d4e5f678901234567890abcdef12345678',
  'e4f5g6h',
  'Ada Lovelace',
  '2 hours ago',
  ' (HEAD -> main, origin/main)',
  'feat(core): initial transit subway routing'
].join(US) + RS + '\n';

export const EXPECTED_SINGLE_COMMIT: RawCommit = {
  shortHash: 'a1b2c3d',
  hash: 'a1b2c3d4e5f678901234567890abcdef12345678',
  parentHashes: ['e4f5g6h'],
  authorName: 'Ada Lovelace',
  relativeDate: '2 hours ago',
  refs: ['HEAD -> main', 'origin/main'],
  subject: 'feat(core): initial transit subway routing'
};

// ============================================================================
// Fixture 2: Emoji & Astral Plane Unicode Commit
// ============================================================================

export const RAW_EMOJI_COMMIT_STREAM = [
  'e7f8a9b',
  'e7f8a9b01234567890abcdef1234567890abcdef',
  'a1b2c3d',
  'Satoshi ⚡ Nakamoto',
  '10 minutes ago',
  ' (tag: v1.0.0-metro🚀)',
  'feat(metro): launch express line 🚀 ✨ 🚇 with zero latency 👨‍💻 東京'
].join(US) + RS + '\n';

export const EXPECTED_EMOJI_COMMIT: RawCommit = {
  shortHash: 'e7f8a9b',
  hash: 'e7f8a9b01234567890abcdef1234567890abcdef',
  parentHashes: ['a1b2c3d'],
  authorName: 'Satoshi ⚡ Nakamoto',
  relativeDate: '10 minutes ago',
  refs: ['tag: v1.0.0-metro🚀'],
  subject: 'feat(metro): launch express line 🚀 ✨ 🚇 with zero latency 👨‍💻 東京'
};

// ============================================================================
// Fixture 3: Quotes, Backslashes, XML & Special Characters
// ============================================================================

export const RAW_QUOTES_SPECIAL_CHARS_STREAM = [
  'c3d4e5f',
  'c3d4e5f678901234567890abcdef1234567890ab',
  'e7f8a9b',
  'Grace "Amazing" Hopper',
  '3 days ago',
  ' (feature/special-chars)',
  'fix(parser): handle "double", \'single\', `backticks`, <xml> & \\backslashes\\ $SHELL {"key":"val"}'
].join(US) + RS + '\n';

export const EXPECTED_QUOTES_SPECIAL_CHARS_COMMIT: RawCommit = {
  shortHash: 'c3d4e5f',
  hash: 'c3d4e5f678901234567890abcdef1234567890ab',
  parentHashes: ['e7f8a9b'],
  authorName: 'Grace "Amazing" Hopper',
  relativeDate: '3 days ago',
  refs: ['feature/special-chars'],
  subject: 'fix(parser): handle "double", \'single\', `backticks`, <xml> & \\backslashes\\ $SHELL {"key":"val"}'
};

// ============================================================================
// Fixture 4: Multiline Subject with Embedded Newlines
// ============================================================================

export const RAW_MULTILINE_STREAM = [
  'd4e5f6a',
  'd4e5f6a78901234567890abcdef1234567890abcd',
  'c3d4e5f',
  'Linus Torvalds',
  '5 days ago',
  '',
  'feat: header line\n\nSecond paragraph description\r\nThird line bullet'
].join(US) + RS + '\n';

export const EXPECTED_MULTILINE_COMMIT: RawCommit = {
  shortHash: 'd4e5f6a',
  hash: 'd4e5f6a78901234567890abcdef1234567890abcd',
  parentHashes: ['c3d4e5f'],
  authorName: 'Linus Torvalds',
  relativeDate: '5 days ago',
  refs: [],
  subject: 'feat: header line\n\nSecond paragraph description\r\nThird line bullet'
};

// ============================================================================
// Fixture 5: Root Commit (Zero Parents)
// ============================================================================

export const RAW_ROOT_COMMIT_STREAM = [
  '0000001',
  '0000001234567890abcdef1234567890abcdef12',
  '', // empty parents
  'Initial Author',
  '1 year ago',
  ' (tag: v0.0.1)',
  'Initial root commit'
].join(US) + RS; // no trailing newline

export const EXPECTED_ROOT_COMMIT: RawCommit = {
  shortHash: '0000001',
  hash: '0000001234567890abcdef1234567890abcdef12',
  parentHashes: [],
  authorName: 'Initial Author',
  relativeDate: '1 year ago',
  refs: ['tag: v0.0.1'],
  subject: 'Initial root commit'
};

// ============================================================================
// Fixture 6: Octopus Merge Commit (3+ Parents)
// ============================================================================

export const RAW_OCTOPUS_MERGE_STREAM = [
  'oct0001',
  'oct0001234567890abcdef1234567890abcdef12',
  'parent1111111111111111111111111111111111 parent2222222222222222222222222222222222 parent3333333333333333333333333333333333',
  'Octopus Merger',
  '4 hours ago',
  ' (HEAD -> main)',
  'Merge 3 branches: feat1, feat2, feat3'
].join(US) + RS + '\n';

export const EXPECTED_OCTOPUS_MERGE_COMMIT: RawCommit = {
  shortHash: 'oct0001',
  hash: 'oct0001234567890abcdef1234567890abcdef12',
  parentHashes: [
    'parent1111111111111111111111111111111111',
    'parent2222222222222222222222222222222222',
    'parent3333333333333333333333333333333333'
  ],
  authorName: 'Octopus Merger',
  relativeDate: '4 hours ago',
  refs: ['HEAD -> main'],
  subject: 'Merge 3 branches: feat1, feat2, feat3'
};

// ============================================================================
// Fixture 7: Complex Decorations (HEAD, Remotes, Multiple Tags, Stash)
// ============================================================================

export const RAW_COMPLEX_REFS_STREAM = [
  'ref0001',
  'ref0001234567890abcdef1234567890abcdef12',
  'parent000',
  'Release Bot',
  '30 minutes ago',
  ' (HEAD -> main, origin/main, origin/HEAD, tag: v2.0.0, tag: v2.0.0-rc1, refs/stash)',
  'chore(release): v2.0.0'
].join(US) + RS + '\n';

export const EXPECTED_COMPLEX_REFS_COMMIT: RawCommit = {
  shortHash: 'ref0001',
  hash: 'ref0001234567890abcdef1234567890abcdef12',
  parentHashes: ['parent000'],
  authorName: 'Release Bot',
  relativeDate: '30 minutes ago',
  refs: [
    'HEAD -> main',
    'origin/main',
    'origin/HEAD',
    'tag: v2.0.0',
    'tag: v2.0.0-rc1',
    'refs/stash'
  ],
  subject: 'chore(release): v2.0.0'
};

// Empty refs variant: " ()" or ""
export const RAW_EMPTY_REFS_STREAM = [
  'ref0002',
  'ref0002234567890abcdef1234567890abcdef12',
  'parent000',
  'Developer',
  '1 hour ago',
  ' ()',
  'clean commit with empty parens decoration'
].join(US) + RS + '\n';

// ============================================================================
// Fixture 8: Windows CRLF & Consecutive Delimiter Stream
// ============================================================================

export const RAW_WINDOWS_CRLF_STREAM =
  ['win001', 'win001hash4567890abcdef1234567890abcdef12', 'p1', 'WinDev', '1d ago', ' (main)', 'win 1'].join(US) + RS + '\r\n' +
  ['win002', 'win002hash4567890abcdef1234567890abcdef12', 'p2', 'WinDev', '2d ago', '', 'win 2'].join(US) + RS + '\r\n';

export const RAW_CONSECUTIVE_DELIMITERS_STREAM = RS + RS + RAW_SINGLE_COMMIT_STREAM + RS + RS;

// ============================================================================
// Fixture 9: 100-Commit Sequence Generator & Deterministic Stream
// ============================================================================

/**
 * Deterministically generates a sequence of N commits.
 */
export function generateCommitSequence(count: number, options?: { withEmojis?: boolean; crlf?: boolean }): {
  rawStream: string;
  expectedCommits: RawCommit[];
} {
  const commits: RawCommit[] = [];
  const parts: string[] = [];
  const newline = options?.crlf ? '\r\n' : '\n';

  for (let i = 0; i < count; i++) {
    const pad = String(i).padStart(7, '0');
    const hash = `hash${pad}4567890abcdef1234567890abcdef1234`;
    const shortHash = pad;
    const parentHash = i === count - 1 ? '' : `hash${String(i + 1).padStart(7, '0')}4567890abcdef1234567890abcdef1234`;
    const authorName = `Author ${i}`;
    const relativeDate = `${i + 1} hours ago`;
    const refs = i === 0 ? ['HEAD -> main', 'origin/main'] : (i === 50 ? ['tag: v0.5.0'] : []);
    const rawRefs = refs.length > 0 ? ` (${refs.join(', ')})` : '';
    const subject = options?.withEmojis && i % 5 === 0
      ? `Commit ${i} 🚇 🚀 milestone`
      : `Commit ${i} standard progress update`;

    const commit: RawCommit = {
      shortHash,
      hash,
      parentHashes: parentHash ? [parentHash] : [],
      authorName,
      relativeDate,
      refs,
      subject
    };
    commits.push(commit);

    const record = [
      shortHash,
      hash,
      parentHash,
      authorName,
      relativeDate,
      rawRefs,
      subject
    ].join(US) + RS + newline;

    parts.push(record);
  }

  return {
    rawStream: parts.join(''),
    expectedCommits: commits
  };
}

export const {
  rawStream: RAW_100_COMMITS_STREAM,
  expectedCommits: EXPECTED_100_COMMITS
} = generateCommitSequence(100);

// ============================================================================
// Fixture 10: Complex Directed Acyclic Graph (DAG) Stream
// ============================================================================

/**
 * Builds a realistic topological DAG representing:
 * - c0: Root commit
 * - c1: Trunk commit
 * - b1: Feature branch commit (forks from c1)
 * - c2: Trunk commit
 * - b2: Feature commit on branch
 * - m1: Merge branch into trunk (parents: c2, b2)
 * - hotfix: Hotfix branch commit (forks from c1)
 * - m_oct: Octopus merge (parents: m1, hotfix, stash)
 * - tip: HEAD tip commit on main
 */
export function generateComplexDagStream(): {
  rawStream: string;
  expectedCommits: RawCommit[];
} {
  const dagData: Array<{
    short: string;
    hash: string;
    parents: string[];
    author: string;
    date: string;
    refs: string[];
    subject: string;
  }> = [
    {
      short: 'tip0001',
      hash: 'tip0001234567890abcdef1234567890abcdef12',
      parents: ['moct001234567890abcdef1234567890abcdef12'],
      author: 'Main Dev',
      date: '10m ago',
      refs: ['HEAD -> main', 'origin/main'],
      subject: 'chore: bump version to 1.1.0'
    },
    {
      short: 'moct001',
      hash: 'moct001234567890abcdef1234567890abcdef12',
      parents: [
        'm1000001234567890abcdef1234567890abcdef12',
        'hot0001234567890abcdef1234567890abcdef12',
        'stash01234567890abcdef1234567890abcdef12'
      ],
      author: 'Merger',
      date: '30m ago',
      refs: [],
      subject: 'Merge branches: feature, hotfix-101, stash-recovery (Octopus)'
    },
    {
      short: 'hot0001',
      hash: 'hot0001234567890abcdef1234567890abcdef12',
      parents: ['c1000001234567890abcdef1234567890abcdef12'],
      author: 'Security Lead',
      date: '1h ago',
      refs: ['origin/hotfix-101'],
      subject: 'fix(sec): prevent memory overflow on huge buffers'
    },
    {
      short: 'stash01',
      hash: 'stash01234567890abcdef1234567890abcdef12',
      parents: ['c2000001234567890abcdef1234567890abcdef12'],
      author: 'Dev',
      date: '1h ago',
      refs: ['refs/stash'],
      subject: 'WIP on trunk: stash WIP changes'
    },
    {
      short: 'm100000',
      hash: 'm1000001234567890abcdef1234567890abcdef12',
      parents: [
        'c2000001234567890abcdef1234567890abcdef12',
        'b2000001234567890abcdef1234567890abcdef12'
      ],
      author: 'Lead',
      date: '2h ago',
      refs: ['tag: v1.0.0'],
      subject: 'Merge feature-transit into main'
    },
    {
      short: 'b200000',
      hash: 'b2000001234567890abcdef1234567890abcdef12',
      parents: ['b1000001234567890abcdef1234567890abcdef12'],
      author: 'Feature Dev',
      date: '3h ago',
      refs: ['feature-transit'],
      subject: 'feat(transit): Bezier cubic route math 🚇'
    },
    {
      short: 'c200000',
      hash: 'c2000001234567890abcdef1234567890abcdef12',
      parents: ['c1000001234567890abcdef1234567890abcdef12'],
      author: 'Main Dev',
      date: '4h ago',
      refs: [],
      subject: 'docs: update subway station specifications'
    },
    {
      short: 'b100000',
      hash: 'b1000001234567890abcdef1234567890abcdef12',
      parents: ['c1000001234567890abcdef1234567890abcdef12'],
      author: 'Feature Dev',
      date: '5h ago',
      refs: [],
      subject: 'feat(transit): greedy lane packing prototype'
    },
    {
      short: 'c100000',
      hash: 'c1000001234567890abcdef1234567890abcdef12',
      parents: ['c0000001234567890abcdef1234567890abcdef12'],
      author: 'Founder',
      date: '1d ago',
      refs: [],
      subject: 'chore: project scaffolding'
    },
    {
      short: 'c000000',
      hash: 'c0000001234567890abcdef1234567890abcdef12',
      parents: [],
      author: 'Founder',
      date: '2d ago',
      refs: ['tag: root'],
      subject: 'Initial commit 🎉'
    }
  ];

  const expectedCommits: RawCommit[] = dagData.map((d) => ({
    shortHash: d.short,
    hash: d.hash,
    parentHashes: d.parents,
    authorName: d.author,
    relativeDate: d.date,
    refs: d.refs,
    subject: d.subject
  }));

  const rawStream = dagData
    .map((d) =>
      [
        d.short,
        d.hash,
        d.parents.join(' '),
        d.author,
        d.date,
        d.refs.length > 0 ? ` (${d.refs.join(', ')})` : '',
        d.subject
      ].join(US) + RS + '\n'
    )
    .join('');

  return { rawStream, expectedCommits };
}

export const {
  rawStream: RAW_COMPLEX_DAG_STREAM,
  expectedCommits: EXPECTED_COMPLEX_DAG_COMMITS
} = generateComplexDagStream();

// ============================================================================
// Fixture 11: Chunk Slicing Utilities
// ============================================================================

/**
 * Splits a raw stream string into Buffer chunks of fixed byte size.
 */
export function chunkStream(stream: string, chunkSize: number): Buffer[] {
  const buf = Buffer.from(stream, 'utf8');
  const chunks: Buffer[] = [];
  for (let offset = 0; offset < buf.length; offset += chunkSize) {
    chunks.push(buf.subarray(offset, Math.min(offset + chunkSize, buf.length)));
  }
  return chunks;
}

/**
 * Splits a raw stream string at specific byte offsets.
 */
export function chunkStreamAtOffsets(stream: string, offsets: number[]): Buffer[] {
  const buf = Buffer.from(stream, 'utf8');
  const chunks: Buffer[] = [];
  let prev = 0;
  for (const off of offsets) {
    if (off > prev && off < buf.length) {
      chunks.push(buf.subarray(prev, off));
      prev = off;
    }
  }
  if (prev < buf.length) {
    chunks.push(buf.subarray(prev));
  }
  return chunks;
}

/**
 * Splits a raw stream into pseudo-random chunks between minSize and maxSize.
 */
export function chunkStreamRandom(stream: string, minSize: number, maxSize: number, seed: number = 42): Buffer[] {
  const buf = Buffer.from(stream, 'utf8');
  const chunks: Buffer[] = [];
  let offset = 0;
  let currentSeed = seed;

  const nextRand = () => {
    currentSeed = (currentSeed * 9301 + 49297) % 233280;
    return currentSeed / 233280;
  };

  while (offset < buf.length) {
    const size = Math.floor(nextRand() * (maxSize - minSize + 1)) + minSize;
    const end = Math.min(offset + size, buf.length);
    chunks.push(buf.subarray(offset, end));
    offset = end;
  }
  return chunks;
}
