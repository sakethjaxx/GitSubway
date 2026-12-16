/**
 * GitSubway Delimited Stream Parser
 *
 * High-performance, zero-dependency stream parser for Git commit histories
 * formatted using ASCII Record Separators (\x1e) and Unit Separators (\x1f).
 *
 * Features:
 * - Multibyte UTF-8 boundary preservation via native StringDecoder
 * - Windows newline (\r\n) sanitation on record boundaries
 * - Normalized RawCommit objects matching src/git/gitTypes.ts
 * - Comprehensive handling of root commits, octopus merges, stashes, and decorations
 */

import { StringDecoder } from 'node:string_decoder';
import type { RawCommit } from './gitTypes';

/** ASCII Record Separator (0x1e) used to terminate each commit record */
export const RECORD_SEPARATOR = '\x1e';
export const RS = RECORD_SEPARATOR;

/** ASCII Unit Separator (0x1f) used to separate fields within a commit record */
export const UNIT_SEPARATOR = '\x1f';
export const US = UNIT_SEPARATOR;

/**
 * Standard Git log format string corresponding to the 7 logical commit fields:
 * 1. %h  - Short commit hash
 * 2. %H  - Full commit hash (40-char SHA)
 * 3. %P  - Parent hashes (space-separated)
 * 4. %an - Author name
 * 5. %cr - Relative date
 * 6. %d  - Ref decorations
 * 7. %s  - Commit subject line
 * Terminated by %x1e (Record Separator)
 */
export const GIT_LOG_FORMAT = '%h%x1f%H%x1f%P%x1f%an%x1f%cr%x1f%d%x1f%s%x1e';

/** Recommended git log arguments for full DAG extraction */
export const GIT_LOG_ARGS: readonly string[] = [
  'log',
  '--all',
  '--topo-order',
  `--format=format:${GIT_LOG_FORMAT}`
];
export const GIT_LOG_BASE_ARGS = GIT_LOG_ARGS;

/**
 * Parses a raw Git decoration string into an array of clean ref names.
 *
 * Handles formats such as:
 * - " (HEAD -> main, origin/main, tag: v1.0.0)" -> ["HEAD -> main", "origin/main", "tag: v1.0.0"]
 * - " (tag: v1.0.0)" -> ["tag: v1.0.0"]
 * - " (refs/stash)" -> ["refs/stash"]
 * - " ()" or "" -> []
 * - "HEAD -> main, origin/main" -> ["HEAD -> main", "origin/main"]
 *
 * @param rawDecorations Raw decoration string from %d
 * @returns Array of trimmed ref strings
 */
export function parseGitDecorations(rawDecorations: string | undefined): string[] {
  if (!rawDecorations) {
    return [];
  }

  let clean = rawDecorations.trim();
  if (clean.length === 0) {
    return [];
  }

  // Strip enclosing parentheses if present
  if (clean.startsWith('(') && clean.endsWith(')')) {
    clean = clean.slice(1, -1).trim();
  }

  if (clean.length === 0) {
    return [];
  }

  return clean
    .split(',')
    .map((ref) => ref.trim())
    .filter((ref) => ref.length > 0);
}

/**
 * Parses a single raw delimited commit record into a normalized RawCommit object.
 * Strips Windows/Unix record-boundary newlines and splits fields by Unit Separator (\x1f).
 *
 * @param rawRecord Raw string slice between \x1e delimiters
 * @returns Normalized RawCommit, or null if the record is empty or invalid
 */
export function parseSingleCommitRecord(rawRecord: string): RawCommit | null {
  // Strip boundary newlines (\r\n or \n) injected by Git or OS line-ending translation
  const sanitized = rawRecord.replace(/^[\r\n]+|[\r\n]+$/g, '');
  if (sanitized.length === 0) {
    return null;
  }

  const fields = sanitized.split(UNIT_SEPARATOR);

  // Extract individual fields with fallback defaults
  const shortHash = fields[0]?.trim() ?? '';
  const hash = fields[1]?.trim() ?? '';
  const rawParents = fields[2]?.trim() ?? '';
  const authorName = fields[3]?.trim() ?? '';
  const relativeDate = fields[4]?.trim() ?? '';
  const rawRefs = fields[5]?.trim() ?? '';

  // Preserve the full subject verbatim, rejoining any internal unit separators if present
  const subject = fields.length > 6 ? fields.slice(6).join(UNIT_SEPARATOR) : '';

  // Reject completely empty hashes (corrupted or malformed chunk)
  if (shortHash.length === 0 && hash.length === 0) {
    return null;
  }

  // Normalize parents: empty string for root commits yields empty array []
  const parentHashes = rawParents.length > 0 ? rawParents.split(/\s+/) : [];

  // Normalize refs
  const refs = parseGitDecorations(rawRefs);

  return {
    shortHash,
    hash,
    parentHashes,
    authorName,
    relativeDate,
    refs,
    subject
  };
}

/**
 * State-preserving streaming parser for delimited Git commit streams.
 * Accumulates streaming chunks (Buffer, Uint8Array, or string), buffers incomplete
 * multibyte UTF-8 sequences, and emits fully formed RawCommit records.
 */
export class StreamParser {
  private decoder = new StringDecoder('utf8');
  private remainder = '';

  /**
   * Ingests a streaming chunk from child_process.stdout and yields complete commit records.
   *
   * @param chunk Buffer, Uint8Array, or string chunk
   * @returns Array of parsed RawCommit records found in this chunk
   */
  public feed(chunk: Buffer | Uint8Array | string): RawCommit[] {
    if (typeof chunk === 'string') {
      this.remainder += chunk;
    } else {
      this.remainder += this.decoder.write(chunk);
    }

    const commits: RawCommit[] = [];
    let rsIndex: number;

    while ((rsIndex = this.remainder.indexOf(RECORD_SEPARATOR)) !== -1) {
      const recordStr = this.remainder.slice(0, rsIndex);
      this.remainder = this.remainder.slice(rsIndex + 1);

      const commit = parseSingleCommitRecord(recordStr);
      if (commit !== null) {
        commits.push(commit);
      }
    }

    return commits;
  }

  /**
   * Alias for feed() to match alternative naming conventions.
   */
  public pushChunk(chunk: Buffer | Uint8Array | string): RawCommit[] {
    return this.feed(chunk);
  }

  /**
   * Flushes any remaining bytes in the decoder and parses any trailing record
   * at the end of the stream.
   *
   * @returns Array of any remaining parsed RawCommit records
   */
  public flush(): RawCommit[] {
    this.remainder += this.decoder.end();
    const commits: RawCommit[] = [];

    if (this.remainder.length > 0) {
      const commit = parseSingleCommitRecord(this.remainder);
      if (commit !== null) {
        commits.push(commit);
      }
      this.remainder = '';
    }

    return commits;
  }

  /**
   * Resets internal buffer and decoder state for reuse.
   */
  public reset(): void {
    this.decoder = new StringDecoder('utf8');
    this.remainder = '';
  }

  /**
   * Gets the length of unparsed text remaining in the internal buffer.
   */
  public get remainderLength(): number {
    return this.remainder.length;
  }

  /**
   * Alias for remainderLength.
   */
  public get bufferLength(): number {
    return this.remainder.length;
  }
}

/** Export alias matching Explorer 1 blueprint */
export const GitStreamParser = StreamParser;

/**
 * Convenient batch parser function for complete stdout strings or buffers.
 * Suitable for use with child_process.execFile results.
 *
 * @param output Complete stdout string, Buffer, or Uint8Array
 * @returns Array of normalized RawCommit records
 */
export function parseGitLogOutput(output: string | Buffer | Uint8Array): RawCommit[] {
  const parser = new StreamParser();
  const commits = parser.feed(output);
  const trailing = parser.flush();
  return commits.concat(trailing);
}
