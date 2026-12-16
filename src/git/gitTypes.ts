/**
 * GitSubway Git Subprocess & Delimited Stream Parsing Contract Types
 */

export interface RawCommit {
  shortHash: string;
  hash: string;
  parentHashes: string[];
  authorName: string;
  relativeDate: string;
  refs: string[]; // parsed from %d e.g. ["HEAD -> main", "origin/main", "tag: v1.0"]
  subject: string;
}

export type GitErrorType =
  | 'NOT_A_GIT_REPOSITORY'
  | 'GIT_NOT_FOUND'
  | 'EMPTY_REPOSITORY'
  | 'BUFFER_OVERFLOW'
  | 'EXECUTION_FAILED';

export interface GitError {
  type: GitErrorType;
  message: string;
  rawError?: unknown;
}

export interface GitFetchResult {
  commits: RawCommit[];
  isDegraded: boolean; // true if fell back to -n 1000 due to 8MB maxBuffer limit
  totalCount: number;
  warning?: string;
  error?: GitError;
}

export interface GitLogOptions {
  skip?: number;
  maxCommits?: number;
  gitPath?: string;
  maxBuffer?: number;
  fallbackLimit?: number;
  suppressErrors?: boolean;
}

export type GitClientOptions = GitLogOptions;

export interface GitAvailabilityResult {
  available: boolean;
  version?: string;
  error?: string;
}
