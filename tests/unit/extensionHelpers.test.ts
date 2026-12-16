import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { discoverWorkspaceRepos, parseDiffRef } from '../../src/repos';
import { buildTransitGraph } from '../../src/graph/graphComposer';
import { GitClient } from '../../src/git/gitClient';

test('diff provider parses path and authority and rejects flags', () => {
  assert.equal(parseDiffRef({path: '/abcdef.diff', authority: 'commit'}), 'abcdef');
  assert.equal(parseDiffRef({path: '/', authority: 'deadbeef'}), 'deadbeef');
  assert.equal(parseDiffRef({path: '/--all.diff', authority: 'commit'}), undefined);
});

test('workspace discovery, paging, status, HEAD parent and custom layout', async t => {
  const root = mkdtempSync(join(tmpdir(), 'metro-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const nested = join(root, 'child');
  mkdirSync(nested);
  const git = (...args: string[]) => execFileSync('git', args, {cwd: nested});
  git('init', '-b', 'main');
  for (const subject of ['one', 'two']) {
    git('-c', 'user.name=Metro', '-c', 'user.email=m@example.test', 'commit', '--allow-empty', '-m', subject);
  }
  // VS Code passes c:\ where git reports C:\, and runners may use 8.3 names: one repo either way.
  const asVsCode = root.replace(/^[A-Z]:/, d => d.toLowerCase());
  assert.deepEqual(await discoverWorkspaceRepos([asVsCode, join(asVsCode, 'child')]), [realpathSync.native(nested)]);
  const client = new GitClient(nested);
  const [head] = (await client.getCommits({maxCommits: 1})).commits;
  const [parent] = (await client.getCommits({skip: 1, maxCommits: 1})).commits;
  assert.equal(head.parentHashes[0], parent.hash);
  assert.equal(await client.workingTreeStation(), undefined);
  writeFileSync(join(nested, 'a'), 'staged');
  git('add', 'a');
  writeFileSync(join(nested, 'a'), 'modified');
  writeFileSync(join(nested, 'b'), 'untracked');
  assert.deepEqual(await client.getWorkingTreeStatus(), {staged: 1, modified: 1, untracked: 1});
  assert.match(await client.workingTreeDiff(), /\+modified/);
  const station = await client.workingTreeStation();
  assert.ok(station);
  assert.deepEqual(station.parentHashes, [head.hash]);
  const graph = buildTransitGraph([station, head, parent], {rowHeight: 60, laneWidth: 36});
  assert.equal(graph.svgWidth, 46);
  assert.equal(graph.svgHeight, 180);
  assert.equal(graph.commits[0].stationType, 'working_tree');
  assert.equal(graph.commits[0].tracks[0].pathData, 'M 5 30 L 5 90');
});

test('SCM methods pass separate Git arguments and reject option-like refs', async () => {
  const calls: string[][] = [];
  const client = new GitClient('.', {runner: async (_, args) => {
    calls.push([...args]);
    return {stdout: '', stderr: ''};
  }});
  await client.fetch();
  await client.pull();
  await client.push();
  await client.cherryPick('deadbeef');
  await client.revert('abc123');
  await client.merge('feature/metro');
  await client.createTag('v2.1', 'HEAD');
  await client.stashPop('stash@{1}');
  await client.stashDrop('stash@{0}');
  assert.equal((await client.merge('--abort')).success, false);
  assert.deepEqual(calls, [
    ['fetch'], ['pull', '--no-edit'], ['push'], ['cherry-pick', 'deadbeef'],
    ['revert', '--no-edit', 'abc123'], ['merge', '--no-edit', 'feature/metro'],
    ['tag', 'v2.1', 'HEAD'], ['stash', 'pop', 'stash@{1}'], ['stash', 'drop', 'stash@{0}']
  ]);
});
