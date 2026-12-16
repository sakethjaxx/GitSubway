import * as path from 'node:path';
import type { Disposable, FileSystemWatcher } from 'vscode';

export type InvalidationCallback = () => void;
type Watch = (root: string, pattern: string) => Pick<FileSystemWatcher,
  'onDidChange' | 'onDidCreate' | 'onDidDelete' | 'dispose'>;

export class GitWatcher {
  private disposables: Disposable[] = [];
  private timer?: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly repoPath: string,
    private readonly onInvalidate: InvalidationCallback,
    private readonly debounceMs = 250,
    private readonly watch: Watch = (root, pattern) => {
      const vscode: typeof import('vscode') = require('vscode');
      return vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(root, pattern));
    }
  ) {}

  start() {
    if (this.disposables.length) return;
    const schedule = () => this.invalidate();
    const watcher = this.watch(path.join(this.repoPath, '.git'), '{HEAD,index,packed-refs,refs/**}');
    this.disposables.push(watcher.onDidChange(schedule), watcher.onDidCreate(schedule),
      watcher.onDidDelete(schedule), watcher);
  }

  onSave(filename: string) {
    const relative = path.relative(this.repoPath, filename);
    if (relative && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) this.invalidate();
  }

  private invalidate() {
    if (!this.disposables.length) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(this.onInvalidate, this.debounceMs);
  }

  dispose() {
    clearTimeout(this.timer);
    for (const item of this.disposables.splice(0)) item.dispose();
  }
}
