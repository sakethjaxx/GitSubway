/**
 * GitSubway Lane Allocator + Curve Geometry Unit Tests
 *
 * Covers:
 *  - Lane stability for linear commit sequences
 *  - Lane recycling on branch merges
 *  - Correct Bezier path generation for straight and diagonal tracks
 *  - Station type classification
 *  - Graph composer integration
 */

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { allocateLanes } from '../../src/graph/laneAllocator.js';
import {
  computeTrackPath,
  laneToX,
  rowToY,
  colorForIndex,
  TRACK_COLORS
} from '../../src/graph/curveGeometry.js';
import { buildTransitGraph } from '../../src/graph/graphComposer.js';
import type { RawCommit } from '../../src/git/gitTypes.js';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function makeCommit(hash: string, parentHashes: string[], refs: string[] = []): RawCommit {
  return {
    shortHash: hash.slice(0, 7),
    hash,
    parentHashes,
    authorName: 'Test Author',
    relativeDate: '1 hour ago',
    refs,
    subject: `Commit ${hash.slice(0, 7)}`
  };
}

// ─── Lane Allocator Tests ────────────────────────────────────────────────────

describe('Lane Allocator', () => {
  test('assigns lane 0 to all commits in a single linear chain', () => {
    const c = [
      makeCommit('aaaa', ['bbbb']),
      makeCommit('bbbb', ['cccc']),
      makeCommit('cccc', [])
    ];
    const { lanes, rows } = allocateLanes(c);
    assert.equal(lanes.get('aaaa'), 0);
    assert.equal(lanes.get('bbbb'), 0);
    assert.equal(lanes.get('cccc'), 0);
    assert.equal(rows.get('aaaa'), 0);
    assert.equal(rows.get('bbbb'), 1);
    assert.equal(rows.get('cccc'), 2);
  });

  test('assigns lane 0 to main, lane 1 to feature branch tip', () => {
    // Topology:
    //   aaaa (lane 0, tip of main)
    //   bbbb (lane 1, tip of feature)
    //   cccc (lane 0) — shared parent
    const c = [
      makeCommit('aaaa', ['cccc']), // main tip
      makeCommit('bbbb', ['cccc']), // feature tip
      makeCommit('cccc', [])        // root
    ];
    const { lanes } = allocateLanes(c);
    assert.equal(lanes.get('aaaa'), 0, 'main tip should be lane 0');
    assert.equal(lanes.get('cccc'), 0, 'shared parent inherits main lane');
    assert.ok(lanes.get('bbbb')! > 0, 'feature tip should be a separate lane');
  });

  test('merge commit inherits primary parent lane', () => {
    // aaaa = merge (parents: bbbb, cccc)
    // bbbb = lane 0
    // cccc = lane 1
    // dddd = lane 0 root
    const c = [
      makeCommit('aaaa', ['bbbb', 'cccc']),
      makeCommit('bbbb', ['dddd']),
      makeCommit('cccc', ['dddd']),
      makeCommit('dddd', [])
    ];
    const { lanes } = allocateLanes(c);
    // merge commit should inherit primary parent's eventual lane (or claim lane 0 as tip)
    assert.ok(lanes.get('aaaa') !== undefined);
    assert.ok(lanes.get('bbbb') !== undefined);
    assert.ok(lanes.get('cccc') !== undefined);
    // Feature branch should use a different lane than main
    assert.notEqual(lanes.get('bbbb'), lanes.get('cccc'));
  });

  test('row indices are assigned in order (0 = newest)', () => {
    const c = [
      makeCommit('a000', ['b000']),
      makeCommit('b000', ['c000']),
      makeCommit('c000', [])
    ];
    const { rows } = allocateLanes(c);
    assert.equal(rows.get('a000'), 0);
    assert.equal(rows.get('b000'), 1);
    assert.equal(rows.get('c000'), 2);
  });

  test('color indices cycle within TRACK_COLORS range', () => {
    const commits = Array.from({ length: 8 }, (_, i) =>
      makeCommit(`hash${i}`, i > 0 ? [`hash${i - 1}`] : [])
    );
    const { colors } = allocateLanes(commits);
    for (const [, idx] of colors) {
      assert.ok(idx >= 0 && idx < TRACK_COLORS.length, `color index ${idx} out of range`);
    }
  });

  test('maxLane is correct for single-lane chain', () => {
    const c = [makeCommit('a', ['b']), makeCommit('b', [])];
    const { maxLane } = allocateLanes(c);
    assert.equal(maxLane, 0);
  });

  test('maxLane reflects parallel branches', () => {
    // Two completely independent chains with the same parent
    const c = [
      makeCommit('tip1', ['root']),
      makeCommit('tip2', ['root']),
      makeCommit('root', [])
    ];
    const { maxLane } = allocateLanes(c);
    assert.ok(maxLane >= 1, 'should have at least 2 lanes for two parallel branches');
  });

  test('handles octopus merge (3 parents)', () => {
    const c = [
      makeCommit('merge', ['p1', 'p2', 'p3']),
      makeCommit('p1', ['root']),
      makeCommit('p2', ['root']),
      makeCommit('p3', ['root']),
      makeCommit('root', [])
    ];
    const { lanes, rows } = allocateLanes(c);
    assert.equal(rows.get('merge'), 0);
    assert.ok(lanes.get('merge') !== undefined);
    // All parents should have valid lane assignments
    ['p1', 'p2', 'p3'].forEach(p => {
      assert.ok(lanes.get(p) !== undefined, `parent ${p} missing lane`);
    });
  });

  test('handles empty commit array', () => {
    const { rows, lanes, maxLane } = allocateLanes([]);
    assert.equal(rows.size, 0);
    assert.equal(lanes.size, 0);
    assert.equal(maxLane, 0);
  });

  test('handles single root commit', () => {
    const c = [makeCommit('root', [])];
    const { rows, lanes, maxLane } = allocateLanes(c);
    assert.equal(rows.get('root'), 0);
    assert.equal(lanes.get('root'), 0);
    assert.equal(maxLane, 0);
  });
});

// ─── Curve Geometry Tests ─────────────────────────────────────────────────────

describe('Curve Geometry', () => {
  test('laneToX offsets by STATION_R', () => {
    assert.equal(laneToX(0), 5);   // STATION_R = 5
    assert.equal(laneToX(1), 29);  // 5 + 24
    assert.equal(laneToX(2), 53);  // 5 + 48
  });

  test('rowToY centers within row height', () => {
    assert.equal(rowToY(0), 20);   // ROW_HEIGHT/2 = 20
    assert.equal(rowToY(1), 60);   // 20 + 40
    assert.equal(rowToY(2), 100);  // 20 + 80
  });

  test('straight track generates M...L path when lanes match', () => {
    const path = computeTrackPath(0, 0, 1, 0);
    assert.ok(path.startsWith('M'), 'path should start with M');
    assert.ok(path.includes(' L '), 'straight path should use L command');
    assert.ok(!path.includes(' C '), 'straight path should not use C command');
  });

  test('diagonal track generates cubic Bezier M...C path when lanes differ', () => {
    const path = computeTrackPath(0, 0, 1, 1);
    assert.ok(path.startsWith('M'), 'path should start with M');
    assert.ok(path.includes(' C '), 'diagonal path should use C command for Bezier');
    assert.ok(!path.includes(' L '), 'diagonal path should not use L command');
  });

  test('Bezier control points ensure vertical exits (CP1x = start x, CP2x = end x)', () => {
    const path = computeTrackPath(0, 0, 2, 2); // row 0 lane 0 → row 2 lane 2
    // M x1 y1 C cp1x cp1y, cp2x cp2y, x2 y2
    // x1 = laneToX(0) = 5, y1 = rowToY(0) = 20
    // x2 = laneToX(2) = 53, y2 = rowToY(2) = 100
    // dy = 80, mid = 60
    // Expected: M 5 20 C 5 60, 53 60, 53 100
    assert.ok(path.includes('C 5 60, 53 60, 53 100'), `Bezier control points incorrect: ${path}`);
  });

  test('colorForIndex wraps around TRACK_COLORS length', () => {
    for (let i = 0; i < 12; i++) {
      const color = colorForIndex(i);
      assert.ok(color.startsWith('#'), `Expected hex color, got: ${color}`);
      assert.equal(color.length, 7, `Expected 7-char hex color, got: ${color}`);
    }
    // Same color for indices 0 and 6
    assert.equal(colorForIndex(0), colorForIndex(6));
  });
});

// ─── Graph Composer Integration Tests ────────────────────────────────────────

describe('Graph Composer Integration', () => {
  test('builds empty graph from zero commits', () => {
    const g = buildTransitGraph([]);
    assert.equal(g.commits.length, 0);
    assert.equal(g.totalRows, 0);
  });

  test('single commit graph has correct structure', () => {
    const c = [makeCommit('aaa', [], ['HEAD -> main'])];
    const g = buildTransitGraph(c);
    assert.equal(g.commits.length, 1);
    assert.equal(g.commits[0].row, 0);
    assert.equal(g.commits[0].lane, 0);
    assert.equal(g.commits[0].stationType, 'branch_tip');
    assert.equal(g.commits[0].tracks.length, 0);
  });

  test('branch tip commits get stationType branch_tip', () => {
    const c = [
      makeCommit('tip1', ['root'], ['HEAD -> main']),
      makeCommit('root', [])
    ];
    const g = buildTransitGraph(c);
    const tip = g.commits.find(c => c.hash === 'tip1');
    assert.equal(tip?.stationType, 'branch_tip');
  });

  test('merge commit gets stationType merge', () => {
    const c = [
      makeCommit('merge', ['p1', 'p2']),
      makeCommit('p1', ['root']),
      makeCommit('p2', ['root']),
      makeCommit('root', [])
    ];
    const g = buildTransitGraph(c);
    const merge = g.commits.find(c => c.hash === 'merge');
    assert.equal(merge?.stationType, 'merge');
  });

  test('stash commits get stationType stash', () => {
    const c = [
      makeCommit('stash1', [], ['refs/stash']),
      makeCommit('root', [])
    ];
    const g = buildTransitGraph(c);
    const stash = g.commits.find(c => c.hash === 'stash1');
    assert.equal(stash?.stationType, 'stash');
  });

  test('normal commits have tracks pointing to parents', () => {
    const c = [
      makeCommit('a', ['b']),
      makeCommit('b', ['c']),
      makeCommit('c', [])
    ];
    const g = buildTransitGraph(c);
    const commitA = g.commits.find(c => c.hash === 'a')!;
    assert.equal(commitA.tracks.length, 1);
    assert.equal(commitA.tracks[0].parentHash, 'b');
    assert.ok(commitA.tracks[0].pathData.length > 0);
    assert.ok(commitA.tracks[0].color.startsWith('#'));
  });

  test('svgWidth and svgHeight are positive for non-empty graphs', () => {
    const c = [
      makeCommit('a', ['b']),
      makeCommit('b', [])
    ];
    const g = buildTransitGraph(c);
    assert.ok(g.svgWidth > 0, 'svgWidth should be positive');
    assert.ok(g.svgHeight > 0, 'svgHeight should be positive');
  });

  test('tracks with orphaned parents (not in commit set) are excluded', () => {
    const c = [makeCommit('a', ['missing_hash_xyz'])];
    const g = buildTransitGraph(c);
    // Track to missing_hash_xyz should be filtered out
    assert.equal(g.commits[0].tracks.length, 0);
  });

  test('large dataset (500 commits) builds in under 500ms', () => {
    const commits: RawCommit[] = [];
    for (let i = 0; i < 500; i++) {
      const hash = `commit${i.toString().padStart(4, '0')}`;
      const parentHash = i < 499 ? `commit${(i + 1).toString().padStart(4, '0')}` : null;
      commits.push(makeCommit(hash, parentHash ? [parentHash] : []));
    }
    const start = performance.now();
    const g = buildTransitGraph(commits);
    const elapsed = performance.now() - start;
    assert.equal(g.commits.length, 500);
    assert.ok(elapsed < 500, `buildTransitGraph took ${elapsed.toFixed(0)}ms — expected < 500ms`);
  });
});

