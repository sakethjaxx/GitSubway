/**
 * GitSubway Graph Composer
 *
 * Composes RawCommit[] from the git engine into VisualCommit[] for the webview,
 * computing lane assignments, Bezier track paths, station types, colors,
 * and the full transit graph data payload.
 */

import type { RawCommit } from '../git/gitTypes';
import type { VisualCommit, SubwayTrack, StationType, TransitPathResult } from './graphTypes';
import { allocateLanes } from './laneAllocator';
import {
  DEFAULT_LAYOUT,
  computeTrackPath,
  computeStashLoopPath,
  colorForIndex,
  laneToX,
  rowToY,
  canvasDimensions,
  LANE_WIDTH,
  STATION_R
} from './curveGeometry';

export interface TransitGraphData {
  commits: VisualCommit[];
  svgWidth: number;
  svgHeight: number;
  totalRows: number;
}

/**
 * Detects whether a ref string represents a stash entry.
 */
function isStashRef(ref: string): boolean {
  return ref.includes('refs/stash') || ref.includes('stash@');
}

/**
 * Determines the StationType for a commit based on its structure and refs.
 */
function getStationType(
  commit: RawCommit,
  isTip: boolean
): StationType {
  if (commit.hash === 'WORKING_TREE') return 'working_tree';
  if (commit.refs.some(isStashRef)) return 'stash';
  if (commit.parentHashes.length >= 2) return 'merge';
  if (isTip) return 'branch_tip';
  return 'normal';
}

/**
 * Builds the complete transit graph from a raw commit list.
 * Commits must be in topo-order (newest first), as returned by git log --topo-order.
 */
export function buildTransitGraph(rawCommits: RawCommit[], layout = DEFAULT_LAYOUT): TransitGraphData {
  if (rawCommits.length === 0) {
    return { commits: [], svgWidth: 0, svgHeight: 0, totalRows: 0 };
  }

  // Phase 1: Lane allocation
  const { rows, lanes, colors, maxLane } = allocateLanes(rawCommits);

  // Determine which commits are branch tips (no children in the commit set)
  const hasChildren = new Set<string>();
  for (const commit of rawCommits) {
    if (commit.hash === 'WORKING_TREE') continue;
    for (const parent of commit.parentHashes) {
      hasChildren.add(parent);
    }
  }

  // Phase 2: Build VisualCommit array
  const visualCommits: VisualCommit[] = rawCommits.map((commit) => {
    const row = rows.get(commit.hash)!;
    const lane = lanes.get(commit.hash)!;
    const colorIdx = colors.get(commit.hash)!;
    const color = colorForIndex(colorIdx);
    const isTip = !hasChildren.has(commit.hash);
    const stationType = getStationType(commit, isTip);

    // Compute outbound track segments (child → each parent)
    const tracks: SubwayTrack[] = [];
    for (let pi = 0; pi < commit.parentHashes.length; pi++) {
      const parentHash = commit.parentHashes[pi];
      const parentRow = rows.get(parentHash);
      const parentLane = lanes.get(parentHash);

      if (parentRow === undefined || parentLane === undefined) continue;

      const isStash = stationType === 'stash';

      let pathData: string;
      if (isStash && pi > 0) {
        // Stash secondary parent: draw a dashed loop arc
        const stashLane = lane + 1;
        pathData = computeStashLoopPath(row, lane, stashLane, layout);
      } else {
        pathData = computeTrackPath(row, lane, parentRow, parentLane, layout);
      }

      // Track color: first parent inherits commit color, merge-in tracks use parent color
      const trackColorIdx = pi === 0 ? colorIdx : (colors.get(parentHash) ?? colorIdx);

      tracks.push({
        childHash: commit.hash,
        parentHash,
        fromLane: lane,
        fromRow: row,
        toLane: parentLane,
        toRow: parentRow,
        pathData,
        color: colorForIndex(trackColorIdx),
        isStash: isStash && pi > 0
      });
    }

    return {
      ...commit,
      row,
      lane,
      color,
      stationType,
      tracks
    };
  });

  const { width, height } = canvasDimensions(rawCommits.length, maxLane, layout);

  return {
    commits: visualCommits,
    svgWidth: width,
    svgHeight: height,
    totalRows: rawCommits.length
  };
}

/**
 * Finds the transit journey (shortest ancestor path) between two commits.
 * Uses BFS through the parent graph.
 *
 * @param commits - VisualCommit array (must include all commits in graph)
 * @param sourceHash - Start commit hash (typically newer)
 * @param targetHash - Destination commit hash (typically older ancestor)
 * @returns TransitPathResult with stops, interchanges, and lines traversed
 */
export function findJourneyPath(
  commits: VisualCommit[],
  sourceHash: string,
  targetHash: string
): TransitPathResult | null {
  if (sourceHash === targetHash) {
    const c = commits.find(c => c.hash === sourceHash || c.shortHash === sourceHash);
    if (!c) return null;
    return { sourceHash, targetHash, stops: [c], interchanges: [], linesTraversed: [c.color] };
  }

  const commitByHash = new Map<string, VisualCommit>();
  for (const c of commits) {
    commitByHash.set(c.hash, c);
    commitByHash.set(c.shortHash, c);
  }

  if (!commitByHash.has(sourceHash) || !commitByHash.has(targetHash)) return null;
  sourceHash = commitByHash.get(sourceHash)!.hash;
  targetHash = commitByHash.get(targetHash)!.hash;
  // BFS from source through parent links
  const queue: string[] = [sourceHash];
  const prev = new Map<string, string>();
  prev.set(sourceHash, '');
  let found = false;

  for (let i = 0; i < queue.length && !found; i++) {
    const current = queue[i];
    const commit = commitByHash.get(current);
    if (!commit) continue;

    for (const parentHash of commit.parentHashes) {
      if (prev.has(parentHash)) continue;
      prev.set(parentHash, current);
      if (parentHash === targetHash) {
        found = true;
        break;
      }
      queue.push(parentHash);
    }
  }

  if (!found && !prev.has(targetHash)) {
    return null;
  }

  // Reconstruct path
  const stops: VisualCommit[] = [];
  let cur = targetHash;
  while (cur) {
    const c = commitByHash.get(cur);
    if (c) stops.push(c);
    cur = prev.get(cur) ?? '';
  }

  stops.reverse();
  const interchanges = stops.filter(s => s.stationType === 'merge');
  const linesTraversed = [...new Set(stops.map(s => s.color))];

  return { sourceHash, targetHash, stops, interchanges, linesTraversed };
}

export { laneToX, rowToY, colorForIndex, LANE_WIDTH, STATION_R };

