/**
 * GitSubway Git Watcher
 *
 * Monitors .git/HEAD and .git/refs/** for changes and debounces
 * invalidation callbacks so auto-refresh fires after each terminal git operation.
 *
 * Uses VS Code's built-in FileSystemWatcher API so no extra polling overhead.
 */

import * as vscode from 'vscode';
import * as path from 'node:path';

export type InvalidationCallback = () => void;

export class GitWatcher {
  private readonly disposables: vscode.Disposable[] = [];
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly debounceMs: number;

  constructor(
    private readonly repoPath: string,
    private readonly onInvalidate: InvalidationCallback,
    debounceMs = 250
  ) {
    this.debounceMs = debounceMs;
  }

  /**
   * Start watching .git/HEAD and .git/refs/** for filesystem changes.
   * Safe to call multiple times — subsequent calls are no-ops.
   */
  public start(): void {
    if (this.disposables.length > 0) return;

    const gitDir = path.join(this.repoPath, '.git');

    // Watch HEAD changes (checkout, commit, rebase)
    const headPattern = new vscode.RelativePattern(
      vscode.Uri.file(gitDir),
      'HEAD'
    );
    const headWatcher = vscode.workspace.createFileSystemWatcher(headPattern);
    headWatcher.onDidChange(() => this.scheduleInvalidation(), this, this.disposables);
    headWatcher.onDidCreate(() => this.scheduleInvalidation(), this, this.disposables);
    this.disposables.push(headWatcher);

    // Watch refs changes (branch create/delete, tag, remote update)
    const refsPattern = new vscode.RelativePattern(
      vscode.Uri.file(gitDir),
      'refs/**'
    );
    const refsWatcher = vscode.workspace.createFileSystemWatcher(refsPattern);
    refsWatcher.onDidChange(() => this.scheduleInvalidation(), this, this.disposables);
    refsWatcher.onDidCreate(() => this.scheduleInvalidation(), this, this.disposables);
    refsWatcher.onDidDelete(() => this.scheduleInvalidation(), this, this.disposables);
    this.disposables.push(refsWatcher);

    // Also watch packed-refs for packed branch/tag updates
    const packedRefsPattern = new vscode.RelativePattern(
      vscode.Uri.file(gitDir),
      'packed-refs'
    );
    const packedWatcher = vscode.workspace.createFileSystemWatcher(packedRefsPattern);
    packedWatcher.onDidChange(() => this.scheduleInvalidation(), this, this.disposables);
    this.disposables.push(packedWatcher);
  }

  private scheduleInvalidation(): void {
    if (this.debounceTimer !== undefined) {
      clearTimeout(this.debounceTimer);
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = undefined;
      this.onInvalidate();
    }, this.debounceMs);
  }

  /** Stop all watchers and clear pending debounce. */
  public dispose(): void {
    if (this.debounceTimer !== undefined) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = undefined;
    }
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}

