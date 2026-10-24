/**
 * GitSubway Extension Host Entry Point
 *
 * Wires together:
 *   - GitClient: headless git log subprocess
 *   - GraphComposer: DAG → TransitGraphData
 *   - GitWatcher: .git/HEAD + refs auto-refresh
 *   - GitSubwayTreeProvider: Native VS Code TreeView in Activity Bar Sidebar (0ms instant load)
 *   - GitSubwayViewProvider: VS Code WebviewView in Activity Bar Sidebar
 *   - SubwayPanel: VS Code WebviewPanel in Editor Tab
 *   - GitSubwayDiffProvider: TextDocumentContentProvider for scheme `gitsubway-diff`
 *   - Interactive SCM actions: checkout, createBranch, reset, diff, init
 */

import * as vscode from 'vscode';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { GitClient } from './git/gitClient';
import { buildTransitGraph } from './graph/graphComposer';
import { GitWatcher } from './git/gitWatcher';

const execFileAsync = promisify(execFile);

// ─── Shared State ─────────────────────────────────────────────────────────────

let panel: vscode.WebviewPanel | undefined;
let gitWatcher: GitWatcher | undefined;
let extensionUri: vscode.Uri;
let treeProvider: GitSubwayTreeProvider | undefined;
let autoOpenedPanelOnce = false;
const activeWebviews = new Set<vscode.Webview>();
let lastGraphPayload: Record<string, unknown> | null = null;

// ─── Native Sidebar TreeView (Stations & Controls) ────────────────────────────

class SubwayTreeItem extends vscode.TreeItem {
  public targetRef?: string | undefined;
  public parentRef?: string | undefined;
  public groupKind?: 'branches' | 'stations' | 'actions' | undefined;

  constructor(
    label: string,
    collapsibleState: vscode.TreeItemCollapsibleState = vscode.TreeItemCollapsibleState.None
  ) {
    super(label, collapsibleState);
  }
}

class GitSubwayTreeProvider implements vscode.TreeDataProvider<SubwayTreeItem> {
  public static readonly viewType = 'gitsubway.stations';
  private _onDidChangeTreeData = new vscode.EventEmitter<SubwayTreeItem | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(private readonly context: vscode.ExtensionContext) {}

  public refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  public getTreeItem(element: SubwayTreeItem): vscode.TreeItem {
    return element;
  }

  public async getChildren(element?: SubwayTreeItem): Promise<SubwayTreeItem[]> {
    // Auto-open the full-screen Subway Map in Editor Tab the first time the user opens the sidebar
    if (!element && !autoOpenedPanelOnce) {
      autoOpenedPanelOnce = true;
      setTimeout(() => {
        openSubwayPanel(this.context);
      }, 50);
    }

    const repoPath = await getRepoPath();

    if (!element) {
      const openMapItem = new SubwayTreeItem(
        '🚇 Open Full Subway Map (Editor Tab)',
        vscode.TreeItemCollapsibleState.None
      );
      openMapItem.description = 'Interactive Canvas';
      openMapItem.tooltip = 'Open the full-screen interactive GitSubway transit map in an editor tab';
      openMapItem.iconPath = new vscode.ThemeIcon('link-external', new vscode.ThemeColor('charts.blue'));
      openMapItem.command = {
        command: 'gitsubway.open',
        title: 'Open Subway Map (Editor Tab)'
      };

      if (!repoPath) {
        const initItem = new SubwayTreeItem(
          'Initialize Git Repository',
          vscode.TreeItemCollapsibleState.None
        );
        initItem.iconPath = new vscode.ThemeIcon('repo-create');
        initItem.command = {
          command: 'gitsubway.init',
          title: 'Initialize Git Repository'
        };
        return [openMapItem, initItem];
      }

      const branchesGroup = new SubwayTreeItem(
        'Transit Lines (Branches)',
        vscode.TreeItemCollapsibleState.Expanded
      );
      branchesGroup.groupKind = 'branches';
      branchesGroup.iconPath = new vscode.ThemeIcon('git-branch', new vscode.ThemeColor('charts.purple'));

      const stationsGroup = new SubwayTreeItem(
        'Recent Stations (Commits)',
        vscode.TreeItemCollapsibleState.Expanded
      );
      stationsGroup.groupKind = 'stations';
      stationsGroup.iconPath = new vscode.ThemeIcon('git-commit', new vscode.ThemeColor('charts.green'));

      const actionsGroup = new SubwayTreeItem(
        'Quick Transit Controls',
        vscode.TreeItemCollapsibleState.Collapsed
      );
      actionsGroup.groupKind = 'actions';
      actionsGroup.iconPath = new vscode.ThemeIcon('tools', new vscode.ThemeColor('charts.orange'));

      return [openMapItem, branchesGroup, stationsGroup, actionsGroup];
    }

    if (!repoPath) return [];
    const client = makeClient(repoPath);

    if (element.groupKind === 'branches') {
      const [branches, headBranch] = await Promise.all([
        client.getBranches(),
        getHeadBranch(repoPath)
      ]);
      if (branches.length === 0) {
        const empty = new SubwayTreeItem('No branches yet');
        empty.iconPath = new vscode.ThemeIcon('info');
        return [empty];
      }
      const colors = ['charts.blue', 'charts.purple', 'charts.green', 'charts.orange', 'charts.red', 'charts.yellow'];
      return branches.map((b, idx) => {
        const isHead = b === headBranch;
        const item = new SubwayTreeItem(b, vscode.TreeItemCollapsibleState.None);
        item.targetRef = b;
        item.contextValue = 'branch';
        item.description = isHead ? '● HEAD (Active Line)' : 'Click to checkout';
        item.tooltip = `Checkout branch ${b}`;
        item.iconPath = new vscode.ThemeIcon(
          isHead ? 'pass-filled' : 'git-branch',
          new vscode.ThemeColor(colors[idx % colors.length]!)
        );
        item.command = {
          command: 'gitsubway.checkout',
          title: 'Checkout Branch',
          arguments: [b]
        };
        return item;
      });
    }

    if (element.groupKind === 'stations') {
      const log = await client.getCommits({ maxCommits: 50, suppressErrors: true });
      if (log.commits.length === 0) {
        const empty = new SubwayTreeItem('No station commits found');
        empty.iconPath = new vscode.ThemeIcon('info');
        return [empty];
      }
      const colors = ['charts.blue', 'charts.purple', 'charts.green', 'charts.orange', 'charts.red', 'charts.yellow'];
      return log.commits.map((c, idx) => {
        const item = new SubwayTreeItem(`${c.shortHash}  ${c.subject}`, vscode.TreeItemCollapsibleState.None);
        item.targetRef = c.hash;
        if (c.parentHashes[0]) {
          item.parentRef = c.parentHashes[0];
        }
        item.contextValue = 'station';
        const refText = c.refs.length > 0 ? `[${c.refs.join(', ')}] · ` : '';
        item.description = `${refText}${c.relativeDate}`;
        item.tooltip = `${c.hash}\nAuthor: ${c.authorName} (${c.relativeDate})\n${c.subject}\n\nClick to view diff`;
        const isMerge = c.parentHashes.length > 1;
        item.iconPath = new vscode.ThemeIcon(
          isMerge ? 'git-merge' : 'circle-filled',
          new vscode.ThemeColor(colors[idx % colors.length]!)
        );
        item.command = {
          command: 'gitsubway.diff',
          title: 'View Commit Diff',
          arguments: [c.hash, c.parentHashes[0]]
        };
        return item;
      });
    }

    if (element.groupKind === 'actions') {
      const refreshItem = new SubwayTreeItem('Refresh Transit Graph');
      refreshItem.iconPath = new vscode.ThemeIcon('refresh');
      refreshItem.command = { command: 'gitsubway.refresh', title: 'Refresh' };

      const checkoutItem = new SubwayTreeItem('Checkout Station or Branch...');
      checkoutItem.iconPath = new vscode.ThemeIcon('git-commit');
      checkoutItem.command = { command: 'gitsubway.checkout', title: 'Checkout' };

      const branchItem = new SubwayTreeItem('Create New Branch at Station...');
      branchItem.iconPath = new vscode.ThemeIcon('git-branch');
      branchItem.command = { command: 'gitsubway.createBranch', title: 'Create Branch' };

      const diffItem = new SubwayTreeItem('Compare Station Diff...');
      diffItem.iconPath = new vscode.ThemeIcon('diff');
      diffItem.command = { command: 'gitsubway.diff', title: 'View Diff' };

      const resetItem = new SubwayTreeItem('Reset Current Branch to Station...');
      resetItem.iconPath = new vscode.ThemeIcon('discard');
      resetItem.command = { command: 'gitsubway.reset', title: 'Reset' };

      return [refreshItem, checkoutItem, branchItem, diffItem, resetItem];
    }

    return [];
  }
}

// ─── TextDocumentContentProvider for Commit Diffs ─────────────────────────────

class GitSubwayDiffProvider implements vscode.TextDocumentContentProvider {
  public static readonly scheme = 'gitsubway-diff';
  private _onDidChange = new vscode.EventEmitter<vscode.Uri>();
  readonly onDidChange = this._onDidChange.event;

  async provideTextDocumentContent(uri: vscode.Uri): Promise<string> {
    const repoPath = await getRepoPath();
    if (!repoPath) return 'No Git repository detected.';

    const raw = uri.path.replace(/^\//, '').replace(/\.diff$/, '') || uri.authority;
    if (!raw || raw === 'empty') return '';

    try {
      const client = makeClient(repoPath);
      const diff = await client.getCommitDiff(raw);
      return diff || `No changes in commit ${raw}.`;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return `Unable to load diff for ${raw}: ${msg}`;
    }
  }
}

// ─── WebviewViewProvider for Activity Bar Sidebar ─────────────────────────────

class GitSubwayViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'gitsubway.view';
  private _view?: vscode.WebviewView | undefined;

  constructor(private readonly context: vscode.ExtensionContext) {}

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this._view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        extensionUri,
        vscode.Uri.joinPath(extensionUri, 'dist'),
        vscode.Uri.joinPath(extensionUri, 'resources')
      ]
    };

    activeWebviews.add(webviewView.webview);
    webviewView.webview.html = buildWebviewHtml(webviewView.webview);

    webviewView.onDidDispose(() => {
      activeWebviews.delete(webviewView.webview);
      if (this._view === webviewView) {
        this._view = undefined;
      }
    });

    webviewView.webview.onDidReceiveMessage(async (msg) => {
      await handleWebviewMessage(msg, webviewView.webview, this.context);
    });

    webviewView.onDidChangeVisibility(() => {
      if (webviewView.visible) {
        activeWebviews.add(webviewView.webview);
        if (lastGraphPayload) {
          try {
            webviewView.webview.postMessage(lastGraphPayload);
          } catch {
            // ignore
          }
        }
        void refreshGraph(webviewView.webview);
      }
    });

    if (!autoOpenedPanelOnce) {
      autoOpenedPanelOnce = true;
      setTimeout(() => {
        openSubwayPanel(this.context);
      }, 50);
    }

    void ensureGitWatcher();
    if (lastGraphPayload) {
      try {
        webviewView.webview.postMessage(lastGraphPayload);
      } catch {
        // ignore
      }
    }
    void refreshGraph(webviewView.webview);
  }
}

// ─── Helper to extract hash/ref from command argument ─────────────────────────

function extractRefArg(arg: unknown): string | undefined {
  if (typeof arg === 'string' && arg.trim().length > 0) {
    return arg.trim();
  }
  if (arg && typeof arg === 'object' && 'targetRef' in arg) {
    const ref = (arg as SubwayTreeItem).targetRef;
    if (typeof ref === 'string' && ref.trim().length > 0) {
      return ref.trim();
    }
  }
  return undefined;
}

function extractParentArg(arg1: unknown, arg2: unknown): string | undefined {
  if (typeof arg2 === 'string' && arg2.trim().length > 0) {
    return arg2.trim();
  }
  if (arg1 && typeof arg1 === 'object' && 'parentRef' in arg1) {
    const p = (arg1 as SubwayTreeItem).parentRef;
    if (typeof p === 'string' && p.trim().length > 0) {
      return p.trim();
    }
  }
  return undefined;
}

// ─── Activation ───────────────────────────────────────────────────────────────

export function activate(context: vscode.ExtensionContext): void {
  extensionUri = context.extensionUri;

  // 1. Register Native Sidebar TreeView Provider ('gitsubway.stations')
  treeProvider = new GitSubwayTreeProvider(context);
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider(GitSubwayTreeProvider.viewType, treeProvider)
  );

  // 2. Register Sidebar WebviewView Provider ('gitsubway.view')
  const sidebarProvider = new GitSubwayViewProvider(context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(GitSubwayViewProvider.viewType, sidebarProvider, {
      webviewOptions: { retainContextWhenHidden: true }
    })
  );

  // 3. Register Diff Content Provider
  const diffProvider = new GitSubwayDiffProvider();
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(GitSubwayDiffProvider.scheme, diffProvider)
  );

  // Command: Open Subway View in Editor Tab
  const openCmd = vscode.commands.registerCommand('gitsubway.open', () => {
    openSubwayPanel(context);
  });

  // Command: Refresh Transit Graph across all webviews & sidebar tree
  const refreshCmd = vscode.commands.registerCommand('gitsubway.refresh', () => {
    treeProvider?.refresh();
    void refreshGraph();
  });

  // Command: Checkout Station Commit or Branch
  const checkoutCmd = vscode.commands.registerCommand('gitsubway.checkout', async (arg?: unknown) => {
    const repoPath = await getRepoPath();
    if (!repoPath) {
      vscode.window.showErrorMessage('GitSubway: No Git repository found.');
      return;
    }

    let targetHash = extractRefArg(arg);
    if (!targetHash) {
      targetHash = await pickCommit(repoPath, 'Select a commit or branch to checkout');
      if (!targetHash) return;
    }

    await runSCMAction(async (client) => client.checkout(targetHash!), `Checkout ${targetHash.slice(0, 8)}`);
  });

  // Command: Create Branch at Station
  const createBranchCmd = vscode.commands.registerCommand('gitsubway.createBranch', async (arg?: unknown) => {
    const repoPath = await getRepoPath();
    if (!repoPath) {
      vscode.window.showErrorMessage('GitSubway: No Git repository found.');
      return;
    }

    let targetHash = extractRefArg(arg);
    if (!targetHash) {
      targetHash = await pickCommit(repoPath, 'Select a commit to branch from (or Esc for HEAD)');
      if (!targetHash) targetHash = 'HEAD';
    }

    const name = await vscode.window.showInputBox({
      prompt: `New branch name starting at ${targetHash.slice(0, 8)}`,
      placeHolder: 'feature/my-branch',
      validateInput: (val) => val.trim().length === 0 ? 'Branch name cannot be empty' : null
    });

    if (name) {
      await runSCMAction(async (client) => client.createBranch(name.trim(), targetHash!), `Branch "${name}" at ${targetHash.slice(0, 8)}`);
    }
  });

  // Command: Reset to Station Commit
  const resetCmd = vscode.commands.registerCommand('gitsubway.reset', async (arg?: unknown, mode?: 'soft' | 'hard') => {
    const repoPath = await getRepoPath();
    if (!repoPath) {
      vscode.window.showErrorMessage('GitSubway: No Git repository found.');
      return;
    }

    let targetHash = extractRefArg(arg);
    if (!targetHash) {
      targetHash = await pickCommit(repoPath, 'Select a commit to reset current branch to');
      if (!targetHash) return;
    }

    let m = typeof mode === 'string' ? mode : undefined;
    if (!m) {
      const modePick = await vscode.window.showQuickPick([
        { label: '↩ Soft Reset', description: 'Keep all working files and staged changes intact', mode: 'soft' as const },
        { label: '⚠ Hard Reset', description: 'Discard all uncommitted changes (destructive)', mode: 'hard' as const }
      ], { placeHolder: `Reset mode for ${targetHash.slice(0, 8)}` });
      if (!modePick) return;
      m = modePick.mode;
    }

    if (m === 'hard') {
      const confirmed = await vscode.window.showWarningMessage(
        `Hard reset to ${targetHash.slice(0, 8)}? All uncommitted changes will be discarded permanently.`,
        { modal: true }, 'Reset (Hard)'
      );
      if (confirmed !== 'Reset (Hard)') return;
    }

    await runSCMAction(async (client) => client.reset(targetHash!, m!), `Reset --${m} to ${targetHash.slice(0, 8)}`);
  });

  // Command: View Diff with Parent
  const diffCmd = vscode.commands.registerCommand('gitsubway.diff', async (arg1?: unknown, arg2?: unknown) => {
    const repoPath = await getRepoPath();
    if (!repoPath) {
      vscode.window.showErrorMessage('GitSubway: No Git repository found.');
      return;
    }

    let targetHash = extractRefArg(arg1);
    let targetParent = extractParentArg(arg1, arg2);

    if (!targetHash) {
      targetHash = await pickCommit(repoPath, 'Select a commit to view diff');
      if (!targetHash) return;
    }

    if (!targetParent) {
      const client = makeClient(repoPath);
      const log = await client.getCommits({ maxCommits: 500, suppressErrors: true });
      const c = log.commits.find(x => x.hash === targetHash || x.shortHash === targetHash);
      if (c && c.parentHashes.length > 0) {
        targetParent = c.parentHashes[0];
      }
    }

    await showCommitDiff(targetHash, targetParent, repoPath);
  });

  // Command: Initialize Git Repository
  const initCmd = vscode.commands.registerCommand('gitsubway.init', async () => {
    await initGitRepository();
  });

  context.subscriptions.push(
    openCmd,
    refreshCmd,
    checkoutCmd,
    createBranchCmd,
    resetCmd,
    diffCmd,
    initCmd
  );

  // Start background watcher if repository exists
  void ensureGitWatcher();
}

export function deactivate(): void {
  gitWatcher?.dispose();
  panel?.dispose();
  activeWebviews.clear();
}

// ─── Webview Panel (Editor Tab) ───────────────────────────────────────────────

function openSubwayPanel(context: vscode.ExtensionContext): void {
  if (panel) {
    panel.reveal(vscode.ViewColumn.One);
    void refreshGraph(panel.webview);
    return;
  }

  panel = vscode.window.createWebviewPanel(
    'gitsubway',
    '🚇 GitSubway',
    vscode.ViewColumn.One,
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [
        extensionUri,
        vscode.Uri.joinPath(extensionUri, 'dist'),
        vscode.Uri.joinPath(extensionUri, 'resources')
      ]
    }
  );

  panel.iconPath = vscode.Uri.joinPath(extensionUri, 'resources', 'subway-icon.svg');
  activeWebviews.add(panel.webview);
  panel.webview.html = buildWebviewHtml(panel.webview);

  panel.webview.onDidReceiveMessage(
    async (msg) => {
      await handleWebviewMessage(msg, panel!.webview, context);
    },
    undefined,
    context.subscriptions
  );

  panel.onDidDispose(() => {
    if (panel) {
      activeWebviews.delete(panel.webview);
    }
    panel = undefined;
  }, undefined, context.subscriptions);

  void ensureGitWatcher();
  if (lastGraphPayload) {
    try {
      panel.webview.postMessage(lastGraphPayload);
    } catch {
      // ignore
    }
  }
  void refreshGraph(panel.webview);
}

function buildWebviewHtml(webview: vscode.Webview): string {
  const scriptUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, 'dist', 'webview.js')
  );

  const nonce = generateNonce();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' ${webview.cspSource}; script-src 'nonce-${nonce}' 'unsafe-inline' ${webview.cspSource}; img-src data: ${webview.cspSource};">
  <title>GitSubway</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      width: 100%;
      height: 100%;
      margin: 0;
      padding: 0;
      overflow: hidden;
    }
    #app {
      width: 100%;
      height: 100%;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    ::-webkit-scrollbar { width: 6px; height: 6px; }
    ::-webkit-scrollbar-track { background: transparent; }
    ::-webkit-scrollbar-thumb { background: #4a4a6a; border-radius: 3px; }
    ::-webkit-scrollbar-thumb:hover { background: #6a6a8a; }
    button:hover { filter: brightness(1.15); }
    button:active { filter: brightness(0.9); }
    .meta-row:hover { background: var(--vscode-list-hoverBackground, rgba(255,255,255,0.05)) !important; }
  </style>
</head>
<body>
  <div id="app"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}

// ─── Graph Loading & Broadcasting ─────────────────────────────────────────────

async function refreshGraph(targetWebview?: vscode.Webview): Promise<void> {
  treeProvider?.refresh();
  const repoPath = await getRepoPath();
  if (!repoPath) {
    const payload = {
      command: 'loadGraph',
      data: { commits: [], svgWidth: 0, svgHeight: 0, totalRows: 0 },
      isDegraded: false,
      warning: 'No Git repository found in workspace.',
      emptyState: 'no-repo'
    };
    lastGraphPayload = payload;
    if (targetWebview) {
      try { targetWebview.postMessage(payload); } catch {}
    }
    postToAllWebviews(payload);
    return;
  }

  const loadingPayload = { command: 'loading' };
  if (targetWebview) {
    try { targetWebview.postMessage(loadingPayload); } catch {}
  }
  postToAllWebviews(loadingPayload);

  try {
    const cfg = vscode.workspace.getConfiguration('gitsubway');
    const maxCommits = cfg.get<number>('maxCommits', 1000);

    const client = makeClient(repoPath);
    const result = await client.getCommits({ maxCommits, suppressErrors: true });

    if (result.error) {
      const payload = {
        command: 'loadGraph',
        data: { commits: [], svgWidth: 0, svgHeight: 0, totalRows: 0 },
        isDegraded: false,
        warning: result.error.message,
        emptyState: result.error.type === 'NOT_A_GIT_REPOSITORY' ? 'no-repo' : 'empty-repo'
      };
      lastGraphPayload = payload;
      if (targetWebview) {
        try { targetWebview.postMessage(payload); } catch {}
      }
      postToAllWebviews(payload);
      return;
    }

    if (result.commits.length === 0) {
      const payload = {
        command: 'loadGraph',
        data: { commits: [], svgWidth: 0, svgHeight: 0, totalRows: 0 },
        isDegraded: false,
        warning: 'The Git repository has no commits yet.',
        emptyState: 'empty-repo'
      };
      lastGraphPayload = payload;
      if (targetWebview) {
        try { targetWebview.postMessage(payload); } catch {}
      }
      postToAllWebviews(payload);
      return;
    }

    const graphData = buildTransitGraph(result.commits);
    const headBranch = await getHeadBranch(repoPath);
    const aheadBehind = await getAheadBehind(repoPath, headBranch);

    const payload = {
      command: 'loadGraph',
      data: graphData,
      isDegraded: result.isDegraded,
      warning: result.warning,
      headBranch,
      aheadBehind,
      emptyState: null
    };
    lastGraphPayload = payload;
    if (targetWebview) {
      try { targetWebview.postMessage(payload); } catch {}
    }
    postToAllWebviews(payload);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const payload = {
      command: 'loadGraph',
      data: { commits: [], svgWidth: 0, svgHeight: 0, totalRows: 0 },
      isDegraded: false,
      warning: `Failed to load repository: ${msg}`,
      emptyState: 'error'
    };
    lastGraphPayload = payload;
    if (targetWebview) {
      try { targetWebview.postMessage(payload); } catch {}
    }
    postToAllWebviews(payload);
  }
}

function postToAllWebviews(message: Record<string, unknown>): void {
  lastGraphPayload = message;
  for (const wv of activeWebviews) {
    try {
      wv.postMessage(message);
    } catch {
      // Do not delete on transient error
    }
  }
}

// ─── Webview Message Dispatcher ───────────────────────────────────────────────

async function handleWebviewMessage(
  msg: Record<string, unknown>,
  senderWebview: vscode.Webview,
  context: vscode.ExtensionContext
): Promise<void> {
  const repoPath = await getRepoPath();

  switch (msg['command']) {
    case 'ready':
      activeWebviews.add(senderWebview);
      if (lastGraphPayload) {
        try { senderWebview.postMessage(lastGraphPayload); } catch {}
      }
      await refreshGraph(senderWebview);
      break;

    case 'refresh':
      await refreshGraph();
      break;

    case 'openEditorTab':
      openSubwayPanel(context);
      break;

    case 'initRepo':
      await initGitRepository();
      break;

    case 'error':
      console.error('[GitSubway Webview Error]', msg['message'], msg['filename'], msg['lineno']);
      break;

    case 'checkout': {
      const hash = msg['hash'] as string;
      if (hash && repoPath) {
        await runSCMAction(async (c) => c.checkout(hash), `Checkout ${hash.slice(0, 8)}`);
      }
      break;
    }

    case 'createBranch': {
      const hash = msg['hash'] as string;
      if (hash && repoPath) {
        const name = await vscode.window.showInputBox({
          prompt: `New branch name starting at ${hash.slice(0, 8)}`,
          placeHolder: 'feature/my-branch',
          validateInput: (val) => val.trim().length === 0 ? 'Branch name cannot be empty' : null
        });
        if (name) {
          await runSCMAction(async (c) => c.createBranch(name.trim(), hash), `Branch "${name}"`);
        }
      }
      break;
    }

    case 'resetSoft': {
      const hash = msg['hash'] as string;
      if (hash && repoPath) {
        await runSCMAction(async (c) => c.reset(hash, 'soft'), `Reset --soft to ${hash.slice(0, 8)}`);
      }
      break;
    }

    case 'resetHard': {
      const hash = msg['hash'] as string;
      if (hash && repoPath) {
        const confirmed = await vscode.window.showWarningMessage(
          `Hard reset to ${hash.slice(0, 8)}? Uncommitted changes will be lost permanently.`,
          { modal: true }, 'Reset (Hard)'
        );
        if (confirmed === 'Reset (Hard)') {
          await runSCMAction(async (c) => c.reset(hash, 'hard'), `Reset --hard to ${hash.slice(0, 8)}`);
        }
      }
      break;
    }

    case 'diff': {
      const hash = msg['hash'] as string;
      const parentHash = msg['parentHash'] as string | undefined;
      if (hash && repoPath) {
        await showCommitDiff(hash, parentHash, repoPath);
      }
      break;
    }

    case 'contextMenu': {
      const hash = msg['hash'] as string;
      if (!hash || !repoPath) break;

      const commit = (await makeClient(repoPath).getCommits({ suppressErrors: true })).commits
        .find(c => c.hash === hash || c.shortHash === hash);
      const label = commit ? `${commit.shortHash}: ${commit.subject.slice(0, 40)}` : hash;

      const choice = await vscode.window.showQuickPick([
        { label: '⬡ Checkout', value: 'checkout', description: 'Switch HEAD to this commit' },
        { label: '⎇ Create Branch Here', value: 'createBranch', description: 'Create and checkout a new branch' },
        { label: '⊟ Diff vs Parent', value: 'diff', description: 'View changes introduced by this commit' },
        { label: '↩ Reset (Soft)', value: 'resetSoft', description: 'Move branch pointer keeping working files' },
        { label: '⚠ Reset (Hard)', value: 'resetHard', description: 'Discard all uncommitted changes' },
        { label: '⎘ Copy Short SHA', value: 'copyShort', description: hash.slice(0, 8) },
        { label: '⎘ Copy Full SHA', value: 'copyFull', description: hash },
        { label: '🗺 Journey From Here', value: 'journeyFrom', description: 'Set as departure station' }
      ], { placeHolder: label });

      if (!choice) break;

      switch (choice.value) {
        case 'checkout':
          await runSCMAction(async (c) => c.checkout(hash), `Checkout ${hash.slice(0, 8)}`);
          break;
        case 'createBranch':
          await vscode.commands.executeCommand('gitsubway.createBranch', hash);
          break;
        case 'diff':
          await showCommitDiff(hash, commit?.parentHashes[0], repoPath);
          break;
        case 'resetSoft':
          await runSCMAction(async (c) => c.reset(hash, 'soft'), `Reset --soft to ${hash.slice(0, 8)}`);
          break;
        case 'resetHard': {
          const confirmed = await vscode.window.showWarningMessage(
            `Hard reset to ${hash.slice(0, 8)}?`, { modal: true }, 'Reset (Hard)'
          );
          if (confirmed === 'Reset (Hard)') {
            await runSCMAction(async (c) => c.reset(hash, 'hard'), `Reset --hard to ${hash.slice(0, 8)}`);
          }
          break;
        }
        case 'copyShort':
          await vscode.env.clipboard.writeText(hash.slice(0, 8));
          vscode.window.showInformationMessage(`GitSubway: Copied ${hash.slice(0, 8)}`);
          break;
        case 'copyFull':
          await vscode.env.clipboard.writeText(hash);
          vscode.window.showInformationMessage(`GitSubway: Copied ${hash}`);
          break;
        case 'journeyFrom':
          senderWebview.postMessage({ command: 'startJourney', hash });
          break;
      }
      break;
    }
  }
}

// ─── Diff Presentation Helper ─────────────────────────────────────────────────

async function showCommitDiff(hash: string, parentHash: string | undefined, repoPath: string): Promise<void> {
  const client = makeClient(repoPath);

  try {
    if (parentHash) {
      const parentUri = vscode.Uri.parse(`${GitSubwayDiffProvider.scheme}://commit/${parentHash}.diff`);
      const childUri = vscode.Uri.parse(`${GitSubwayDiffProvider.scheme}://commit/${hash}.diff`);
      const title = `${parentHash.slice(0, 7)} ↔ ${hash.slice(0, 7)}`;

      try {
        await vscode.commands.executeCommand('vscode.diff', parentUri, childUri, title, { preview: true });
        return;
      } catch {
        // Fallback to diff document below
      }
    }

    const diff = await client.getCommitDiff(hash, parentHash);
    const doc = await vscode.workspace.openTextDocument({
      content: diff || `# Commit ${hash}\n# No file differences found.`,
      language: 'diff'
    });
    await vscode.window.showTextDocument(doc, { preview: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    vscode.window.showErrorMessage(`GitSubway: Could not open diff for ${hash.slice(0, 8)}: ${msg}`);
  }
}

// ─── Helpers & Utilities ──────────────────────────────────────────────────────

async function initGitRepository(): Promise<void> {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) {
    vscode.window.showErrorMessage('GitSubway: Open a folder in VS Code first to initialize a Git repository.');
    return;
  }

  const targetPath = folders[0]!.uri.fsPath;
  const client = makeClient(targetPath);
  const result = await client.init('feat: initial commit');

  if (result.success) {
    vscode.window.showInformationMessage(`GitSubway: Initialized Git repository at ${targetPath}.`);
    void ensureGitWatcher();
    await refreshGraph();
  } else {
    vscode.window.showErrorMessage(`GitSubway: Failed to initialize Git repository: ${result.error}`);
  }
}

async function pickCommit(repoPath: string, placeHolder: string): Promise<string | undefined> {
  const client = makeClient(repoPath);
  const log = await client.getCommits({ maxCommits: 300, suppressErrors: true });

  if (log.commits.length === 0) {
    vscode.window.showInformationMessage('GitSubway: No commits found in repository.');
    return undefined;
  }

  const items: Array<vscode.QuickPickItem & { hash: string }> = log.commits.map((c) => {
    const item: vscode.QuickPickItem & { hash: string } = {
      label: `${c.shortHash}  ${c.subject}`,
      detail: `${c.authorName} · ${c.relativeDate}`,
      hash: c.hash
    };
    if (c.refs.length > 0) {
      item.description = `[${c.refs.join(', ')}]`;
    }
    return item;
  });

  const selected = await vscode.window.showQuickPick(items, { placeHolder, matchOnDescription: true, matchOnDetail: true });
  return selected?.hash;
}

export async function getRepoPath(): Promise<string | undefined> {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders || folders.length === 0) return undefined;

  // Fast path: check .git folder presence synchronously first (0.01ms)
  for (const folder of folders) {
    const gitDir = path.join(folder.uri.fsPath, '.git');
    if (fs.existsSync(gitDir)) {
      return folder.uri.fsPath;
    }
  }

  // Fallback: git rev-parse --show-toplevel for nested subfolder workspaces
  for (const folder of folders) {
    try {
      const { stdout } = await execFileAsync('git', ['rev-parse', '--show-toplevel'], {
        cwd: folder.uri.fsPath,
        windowsHide: true
      });
      const resolved = stdout.trim();
      if (resolved && fs.existsSync(resolved)) {
        return resolved;
      }
    } catch {
      // Not a git repository in this folder
    }
  }

  return undefined;
}

function makeClient(repoPath: string): GitClient {
  const cfg = vscode.workspace.getConfiguration('gitsubway');
  const maxCommits = cfg.get<number>('maxCommits', 1000);
  return new GitClient(repoPath, { maxCommits });
}

async function ensureGitWatcher(): Promise<void> {
  const repoPath = await getRepoPath();
  if (!repoPath) return;

  const cfg = vscode.workspace.getConfiguration('gitsubway');
  const autoRefresh = cfg.get<boolean>('autoRefresh', true);

  if (autoRefresh && !gitWatcher) {
    gitWatcher = new GitWatcher(repoPath, () => {
      void refreshGraph();
    });
    gitWatcher.start();
  }
}

async function runSCMAction(
  action: (client: GitClient) => Promise<{ success: boolean; error?: string }>,
  label: string
): Promise<void> {
  const repoPath = await getRepoPath();
  if (!repoPath) {
    vscode.window.showErrorMessage('GitSubway: No Git repository found.');
    return;
  }
  const client = makeClient(repoPath);
  const result = await action(client);
  if (result.success) {
    vscode.window.showInformationMessage(`GitSubway: ${label} completed.`);
    await refreshGraph();
  } else {
    vscode.window.showErrorMessage(`GitSubway: ${label} failed — ${result.error ?? 'unknown error'}`);
  }
}

async function getHeadBranch(repoPath: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync('git', ['symbolic-ref', '--short', 'HEAD'], {
      cwd: repoPath, windowsHide: true
    });
    return stdout.trim() || 'HEAD';
  } catch {
    return 'HEAD';
  }
}

async function getAheadBehind(repoPath: string, branch: string): Promise<string> {
  try {
    const { stdout } = await execFileAsync(
      'git', ['rev-list', '--left-right', '--count', `${branch}...origin/${branch}`],
      { cwd: repoPath, windowsHide: true }
    );
    const [ahead, behind] = stdout.trim().split('\t').map(Number);
    if (ahead === undefined || behind === undefined || isNaN(ahead) || isNaN(behind)) return '';
    const parts: string[] = [];
    if (ahead > 0) parts.push(`↑${ahead}`);
    if (behind > 0) parts.push(`↓${behind}`);
    return parts.length ? parts.join(' ') : 'up to date';
  } catch {
    return '';
  }
}

function generateNonce(): string {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}
