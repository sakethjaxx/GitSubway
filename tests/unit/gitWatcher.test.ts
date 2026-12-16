import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { GitWatcher } from '../../src/git/gitWatcher';

test('coalesces create/change/delete and cancels queued refresh on disposal', async () => {
  const events: Array<() => void> = [];
  let calls = 0, disposed = 0;
  const dispose = () => { disposed++; };
  const subscribe = (listener: (...args: any[]) => unknown) => {
    events.push(listener);
    return { dispose };
  };
  const watcher = new GitWatcher('.', () => { calls++; }, 10, () => ({
    onDidChange: subscribe, onDidCreate: subscribe, onDidDelete: subscribe, dispose
  }));
  watcher.start();
  watcher.start();
  assert.equal(events.length, 3);
  events.forEach(fire => fire());
  watcher.onSave('file.ts');
  await delay(40);
  assert.equal(calls, 1);
  events[0]();
  watcher.dispose();
  watcher.dispose();
  await delay(40);
  assert.equal(disposed, 4);
  assert.equal(calls, 1);
});
