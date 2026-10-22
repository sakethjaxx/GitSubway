/**
 * GitSubway Greedy Lane Allocation Engine
 *
 * Assigns each commit to a horizontal "lane" (column) representing a transit line.
 * Algorithm:
 *   1. Process commits in topo-order (children before parents).
 *   2. Each branch root claims the lowest available lane index.
 *   3. When a commit has exactly one child already assigned to a lane, the commit
 *      inherits that lane (lane stability / straight tracks).
 *   4. When a branch merges, the source lane is immediately recycled for reuse.
 *   5. Merge commits (2+ parents) inherit the child's lane; other parents get new lanes.
 *
 * Complexity: O(n · L) where n = commit count and L = max concurrent lanes.
 */

import type { RawCommit } from '../git/gitTypes';

/** Maximum number of simultaneous transit lines (for color cycling) */
export const MAX_LANE_COLORS = 6;

/** Result of the lane allocation pass */
export interface LaneAllocationResult {
  /** Commit hash → assigned row index (0 = newest) */
  rows: Map<string, number>;
  /** Commit hash → assigned lane index (0 = leftmost) */
  lanes: Map<string, number>;
  /** Commit hash → color index (0-5 cycles through design tokens) */
  colors: Map<string, number>;
  /** Total lane width (max concurrent lanes used) */
  maxLane: number;
}

/**
 * Runs the greedy lane allocation algorithm over a topologically-ordered
 * commit list (index 0 = newest commit).
 *
 * @param commits - RawCommit array in topo-order (newest first, as git log returns)
 * @returns LaneAllocationResult with row, lane, and color maps
 */
export function allocateLanes(commits: RawCommit[]): LaneAllocationResult {
  const rows = new Map<string, number>();
  const lanes = new Map<string, number>();
  const colors = new Map<string, number>();

  // Track active lane occupants: laneIndex → hash of current occupant
  // An empty slot (undefined) means lane is free.
  const laneOccupants: Array<string | undefined> = [];

  // Track for each hash: which child hash already consumed it (for lane inheritance)
  const childrenOf = new Map<string, string[]>();

  // Build children lookup first (we need it for lane inheritance)
  for (const commit of commits) {
    for (const parentHash of commit.parentHashes) {
      const kids = childrenOf.get(parentHash) ?? [];
      kids.push(commit.hash);
      childrenOf.set(parentHash, kids);
    }
  }

  // Lane color assignment: tracks the "birth color" of each lane index
  const laneColors = new Map<number, number>();

  let maxLane = 0;

  // Process commits in order (index 0 = newest)
  for (let row = 0; row < commits.length; row++) {
    const commit = commits[row];
    rows.set(commit.hash, row);

    // Determine which lane to assign to this commit
    let assignedLane: number;

    const myChildren = childrenOf.get(commit.hash) ?? [];

    if (myChildren.length === 0) {
      // Branch tip: claim a new free lane
      assignedLane = claimNewLane(laneOccupants, commit.hash);
    } else {
      // Find the first child that was assigned to a lane where this commit
      // is the "primary parent" (parentHashes[0]). Inherit that lane.
      let inheritedLane: number | undefined;
      for (const childHash of myChildren) {
        const childLane = lanes.get(childHash);
        if (childLane === undefined) continue;
        const childCommit = commits[rows.get(childHash)!];
        if (childCommit && childCommit.parentHashes[0] === commit.hash) {
          // This child is on this lane and we're the primary parent — inherit
          if (laneOccupants[childLane] === childHash) {
            inheritedLane = childLane;
            break;
          }
        }
      }

      if (inheritedLane !== undefined) {
        // Inherit the lane from child
        assignedLane = inheritedLane;
        laneOccupants[assignedLane] = commit.hash;
      } else {
        // All children are on other lanes; we need a new lane
        assignedLane = claimNewLane(laneOccupants, commit.hash);
      }

      // Release lanes of children that are now fully handled
      // (i.e., the child's only active path was through this commit)
      for (const childHash of myChildren) {
        const childLane = lanes.get(childHash);
        if (childLane === undefined) continue;
        if (childLane !== assignedLane && laneOccupants[childLane] === childHash) {
          // The child is on a different lane — release it
          laneOccupants[childLane] = undefined;
        }
      }
    }

    lanes.set(commit.hash, assignedLane);
    maxLane = Math.max(maxLane, assignedLane);

    // Assign color: inherit from the lane's existing color or pick a new one
    if (!laneColors.has(assignedLane)) {
      laneColors.set(assignedLane, assignedLane % MAX_LANE_COLORS);
    }
    colors.set(commit.hash, laneColors.get(assignedLane)!);

    // For merge commits with multiple parents, the non-primary parents
    // will be assigned lanes when they are encountered in the loop.
    // We pre-register this commit as a child of all parents (done above).
  }

  return { rows, lanes, colors, maxLane };
}

/** Returns the lowest free lane index, claiming it for the given hash */
function claimNewLane(laneOccupants: Array<string | undefined>, hash: string): number {
  for (let i = 0; i < laneOccupants.length; i++) {
    if (laneOccupants[i] === undefined) {
      laneOccupants[i] = hash;
      return i;
    }
  }
  laneOccupants.push(hash);
  return laneOccupants.length - 1;
}

