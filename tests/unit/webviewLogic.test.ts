import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { buildTransitGraph, findJourneyPath } from '../../src/graph/graphComposer';
import { TRACK_COLORS } from '../../src/graph/curveGeometry';
import { filterCommits, indexTracks, visibleTracks, trackMarkup, refBadges, skeletonMarkup } from '../../src/webview/renderer';
import { inspectorBounds } from '../../src/webview/drawer';
import { icon } from '../../src/webview/icons';
import { CSS } from '../../src/webview/styles';
import { RowOffsets, VirtualScroller } from '../../src/webview/scroller';

const { commits } = buildTransitGraph(['merge', 'local', 'express', 'base'].map((hash, i) => ({
  hash, shortHash: hash[0], parentHashes: [['local', 'express'], ['base'], ['base'], []][i],
  subject: i === 1 ? 'hidden' : 'Metro', authorName: 'Ada', relativeDate: '', refs: i ? [] : ['main']
})));

test('filter matches subjects, authors and refs and reroutes the remaining curve', () => {
  assert.equal(filterCommits(commits, ' ada ').length, 4);
  assert.equal(filterCommits(commits, 'MAIN', true).length, 1);
  const filtered = filterCommits(commits, 'metro');
  assert.equal(filtered.length, 3);
  indexTracks(filtered);
  assert.match(trackMarkup(visibleTracks(0, 2), new RowOffsets(3, 40), {rowHeight: 40, laneWidth: 24}), /M 5 20 C 5 40, 29 40, 29 60/);
});

test('journey follows parents from short and full hashes', () => {
  const path = findJourneyPath(commits, 'merge', 'b');
  assert.deepEqual(path?.stops.map(c => c.hash), ['merge', 'local', 'base']);
  assert.equal(path?.interchanges.length, 1);
  assert.equal(findJourneyPath(commits, 'base', 'merge'), null);
});

test('window clamps at either end of a 10k map', () => {
  const s = new VirtualScroller(2);
  assert.deepEqual(s.window(0, 200, 50, 10000), {startRow: 0, endRow: 6});
  assert.deepEqual(s.window(499800, 200, 50, 10000), {startRow: 9994, endRow: 9999});
});

test('design system tokens, icons, badges and UI sources adhere to strict visual rules', () => {
  // No purple, cyan, or neon track palette colors
  const banned = new Set(['#38bdf8', '#a855f7', '#ec4899', '#06b6d4']);
  for (const c of TRACK_COLORS) {
    assert.ok(!banned.has(c.toLowerCase()), `Banned neon/purple/cyan color found: ${c}`);
  }

  // CSS avoids glassmorphism, gradients, and heavy drop shadows, and keeps radius <= 8px
  assert.doesNotMatch(CSS, /backdrop-filter|linear-gradient|radial-gradient|box-shadow/i);
  for (const m of CSS.matchAll(/border-radius:\s*(\d+)px/g)) {
    assert.ok(Number(m[1]) <= 8, `Border radius ${m[1]}px exceeds 8px max`);
  }

  // Lucide stroke icons render at 16px and 20px
  assert.match(icon('branch', 16), /width="16" height="16"/);
  assert.match(icon('gitGraph', 20), /width="20" height="20"/);

  // Ref badges format HEAD, tags, and overflow cleanly without emojis
  const badges = refBadges(['HEAD -> main', 'tag: v2.4.0', 'origin/main'], 2);
  assert.match(badges, /gs-ref--head.*>main</);
  assert.match(badges, /border-style:dashed.*>v2\.4\.0</);
  assert.match(badges, /\+1/);

  // Loading skeleton renders requested row count
  assert.equal((skeletonMarkup(6).match(/gs-skel/g) ?? []).length, 6);

  // Zero emoji icons anywhere in webview or extension UI source files
  const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const uiFiles = [
    'src/extension.ts',
    'src/webview/index.ts',
    'src/webview/renderer.ts',
    'src/webview/drawer.ts',
    'src/webview/icons.ts',
    'src/webview/styles.ts'
  ];
  for (const rel of uiFiles) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    assert.ok(!emojiRegex.test(content), `Emoji glyph found in ${rel}`);
  }
});

test('wrapped subjects keep stations and rerouted tracks aligned', () => {
  const offsets = new RowOffsets(4, 40);
  offsets.measure(0, [74, 40, 57]);
  assert.deepEqual([offsets.center(0), offsets.center(2), offsets.top(4)], [37, 143, 211]);
  assert.equal(offsets.at(113), 1);
  assert.equal(offsets.at(114), 2);
  indexTracks(commits);
  const paths = trackMarkup(visibleTracks(1, 1), offsets, {rowHeight: 40, laneWidth: 24});
  assert.match(paths, /M 5 37 C 5 90, 29 90, 29 143/);
  offsets.measure(0, [40, 40, 40]);
  assert.equal(offsets.top(4), 160);
});

test('details dock below narrow editors and leave room for history', () => {
  assert.deepEqual(inspectorBounds(720, 800), {bottom: true, min: 140, max: 520});
  assert.equal(inspectorBounds(980, 800).bottom, false);
  assert.ok(inspectorBounds(760, 800).max <= 340);
  assert.ok(inspectorBounds(320, 180).max < 180);
});
