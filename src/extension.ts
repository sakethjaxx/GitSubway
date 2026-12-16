/**
 * GitSubway Extension Host Entry Point
 *
 * Wires together:
 *   - GitClient: headless git log subprocess
 *   - GraphComposer: DAG → TransitGraphData
 *   - GitWatcher: .git/HEAD + refs auto-refresh
 *   - GitSubwayTreeProvider: Native VS Code TreeView in Activity Bar Sidebar (0ms instant load)
 *   - SubwayPanel: VS Code WebviewPanel in Editor Tab
 *   - GitSubwayDiffProvider: TextDocumentContentProvider for scheme `gitsubway-diff`
 *   - Interactive SCM actions: checkout, createBranch, reset, diff, init
 */

import * as vscode from 'vscode';
import { parseDiffRef, discoverWorkspaceRepos } from './repos';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { RawCommit } from './git/gitTypes';
import { GitClient } from './git/gitClient';
import { buildTransitGraph } from './graph/graphComposer';
import { GitWatcher } from './git/gitWatcher';

const execFileAsync = promisify(execFile);

// ─── Shared State ─────────────────────────────────────────────────────────────

const actions = {
  "fetch": "Fetch",
  "pull": "Pull",
  "push": "Push",
  "cherryPick": "Cherry-Pick",
  "revert": "Revert",
  "merge": "Merge into HEAD",
  "createTag": "Create Tag",
  "selectRepo": "Select Repository"
};
let workspaceState: vscode.Memento;
let repos: string[] = [];
let discovering: Promise<void> | undefined;
let generation = 0;

let panel: vscode.WebviewPanel | undefined;
let gitWatcher: GitWatcher | undefined;
let extensionUri: vscode.Uri;
let treeProvider: GitSubwayTreeProvider | undefined;
let autoOpenedPanelOnce = false;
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
        'Open subway map',
        vscode.TreeItemCollapsibleState.None
      );
      openMapItem.description = 'Editor tab';
      openMapItem.tooltip = 'Open the full interactive commit map in an editor tab';
      openMapItem.iconPath = new vscode.ThemeIcon('link-external');
      openMapItem.command = {
        command: 'gitsubway.open',
        title: 'Open Subway Map (Editor Tab)'
      };

      if (!repoPath) {
        const initItem = new SubwayTreeItem(
          'Initialize repository',
          vscode.TreeItemCollapsibleState.None
        );
        initItem.iconPath = new vscode.ThemeIcon('repo-create');
        initItem.command = {
          command: 'gitsubway.init',
          title: 'Initialize repository'
        };
        return [openMapItem, initItem];
      }

      const branchesGroup = new SubwayTreeItem(
        'Branches',
        vscode.TreeItemCollapsibleState.Expanded
      );
      branchesGroup.groupKind = 'branches';
      branchesGroup.iconPath = new vscode.ThemeIcon('git-branch');

      const stationsGroup = new SubwayTreeItem(
        'Recent commits',
        vscode.TreeItemCollapsibleState.Expanded
      );
      stationsGroup.groupKind = 'stations';
      stationsGroup.iconPath = new vscode.ThemeIcon('git-commit');

      const actionsGroup = new SubwayTreeItem(
        'Actions',
        vscode.TreeItemCollapsibleState.Expanded
      );
      actionsGroup.groupKind = 'actions';
      actionsGroup.iconPath = new vscode.ThemeIcon('tools');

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
      return branches.map((b) => {
        const isHead = b === headBranch;
        const item = new SubwayTreeItem(b, vscode.TreeItemCollapsibleState.None);
        item.targetRef = b;
        item.contextValue = 'branch';
        item.description = isHead ? 'HEAD' : '';
        item.tooltip = isHead ? `${b} is checked out` : `Check out ${b}`;
        item.iconPath = new vscode.ThemeIcon(isHead ? 'check' : 'git-branch');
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
        const empty = new SubwayTreeItem('No commits found');
        empty.iconPath = new vscode.ThemeIcon('info');
        return [empty];
      }
      return log.commits.map((c) => {
        const item = new SubwayTreeItem(c.subject, vscode.TreeItemCollapsibleState.None);
        item.targetRef = c.hash;
        if (c.parentHashes[0]) {
          item.parentRef = c.parentHashes[0];
        }
        item.contextValue = 'station';
        const refText = c.refs.length > 0 ? `[${c.refs.join(', ')}] · ` : '';
        item.description = `${c.shortHash} · ${refText}${c.relativeDate}`;
        item.tooltip = `${c.hash}\nAuthor: ${c.authorName} (${c.relativeDate})\n${c.subject}\n\nClick to view diff`;
        item.iconPath = new vscode.ThemeIcon(c.parentHashes.length > 1 ? 'git-merge' : 'git-commit');
        item.command = {
          command: 'gitsubway.diff',
          title: 'View Commit Diff',
          arguments: [c.hash, c.parentHashes[0]]
        };
        return item;
      });
    }

    if (element.groupKind === 'actions') {
      const refreshItem = new SubwayTreeItem('Refresh history');
      refreshItem.iconPath = new vscode.ThemeIcon('refresh');
      refreshItem.command = { command: 'gitsubway.refresh', title: 'Refresh' };

      const checkoutItem = new SubwayTreeItem('Check out commit or branch…');
      checkoutItem.iconPath = new vscode.ThemeIcon('git-commit');
      checkoutItem.command = { command: 'gitsubway.checkout', title: 'Checkout' };

      const branchItem = new SubwayTreeItem('New branch from commit…');
      branchItem.iconPath = new vscode.ThemeIcon('git-branch');
      branchItem.command = { command: 'gitsubway.createBranch', title: 'Create Branch' };

      const diffItem = new SubwayTreeItem('Compare commit with parent…');
      diffItem.iconPath = new vscode.ThemeIcon('diff');
      diffItem.command = { command: 'gitsubway.diff', title: 'View Diff' };

      const resetItem = new SubwayTreeItem('Reset branch to commit…');
      resetItem.iconPath = new vscode.ThemeIcon('discard');
      resetItem.command = { command: 'gitsubway.reset', title: 'Reset' };

      const actionIcons: Record<string, string> = {
        fetch: 'cloud-download',
        pull: 'arrow-down',
        push: 'arrow-up',
        cherryPick: 'git-pull-request',
        revert: 'history',
        merge: 'git-merge',
        createTag: 'tag',
        selectRepo: 'repo'
      };
      const extra = Object.entries(actions).map(([id, title]) => {
        const item = new SubwayTreeItem(title);
        item.iconPath = new vscode.ThemeIcon(actionIcons[id] ?? 'circle-outline');
        item.command = { command: 'gitsubway.' + id, title };
        return item;
      });
      return [...extra, refreshItem, checkoutItem, branchItem, diffItem, resetItem];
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

    const raw = parseDiffRef(uri);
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

export function activate(context: vscode.ExtensionContext) {
  extensionUri = context.extensionUri;
  workspaceState = context.workspaceState;
  context.subscriptions.push(vscode.workspace.onDidSaveTextDocument(doc => {
    if (doc.uri.scheme === 'file') gitWatcher?.onSave(doc.uri.fsPath);
  }));
  context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => selectRepository(undefined, false)));
  context.subscriptions.push(vscode.commands.registerCommand('gitsubway.selectRepo', selectRepository));
  for (const id of Object.keys(actions) as (keyof typeof actions)[]) {
    if (id === 'selectRepo') continue;
    const title = actions[id];
    context.subscriptions.push(vscode.commands.registerCommand('gitsubway.' + id, async arg => {
      const repo = await getRepoPath();
      if (!repo) return vscode.window.showWarningMessage('No Git repository found.');
      if (id === 'fetch' || id === 'pull' || id === 'push') {
        return runSCMAction(repo, client => client[id](), title);
      }
      const ref = extractRefArg(arg) ?? await pickCommit(repo, title);
      if (!ref) return;
      if (id === 'createTag') {
        const name = await vscode.window.showInputBox({ prompt: 'Tag name at ' + ref.slice(0, 8) });
        if (name?.trim()) await runSCMAction(repo, client => client.createTag(name.trim(), ref), title);
        return;
      }
      if (await vscode.window.showWarningMessage(title + ' ' + ref.slice(0, 8) + ' in ' + repo + '?', { modal: true }, title)) {
        await runSCMAction(repo, client => client[id](ref), title);
      }
    }));
  }

  // 1. Register Native Sidebar TreeView Provider ('gitsubway.stations')
  treeProvider = new GitSubwayTreeProvider(context);
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider(GitSubwayTreeProvider.viewType, treeProvider)
  );

  // 2. Register Diff Content Provider
  const diffProvider = new GitSubwayDiffProvider();
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(GitSubwayDiffProvider.scheme, diffProvider)
  );

  // Command: Open Subway View in Editor Tab
  const openCmd = vscode.commands.registerCommand('gitsubway.open', () => {
    openSubwayPanel(context);
  });

  // Command: Refresh Transit Graph in the editor and sidebar tree
  const refreshCmd = vscode.commands.registerCommand('gitsubway.refresh', () => selectRepository(undefined, false));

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

    await runSCMAction(repoPath, async (client) => client.checkout(targetHash!), `Checkout ${targetHash.slice(0, 8)}`);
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
      await runSCMAction(repoPath, async (client) => client.createBranch(name.trim(), targetHash!), `Branch "${name}" at ${targetHash.slice(0, 8)}`);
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
        { label: '$(discard) Soft reset', description: 'Keep all working files and staged changes intact', mode: 'soft' as const },
        { label: '$(warning) Hard reset', description: 'Discard all uncommitted changes (destructive)', mode: 'hard' as const }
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

    await runSCMAction(repoPath, async (client) => client.reset(targetHash!, m!), `Reset --${m} to ${targetHash.slice(0, 8)}`);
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

  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
    if (!event.affectsConfiguration('gitsubway')) return;
    if (event.affectsConfiguration('gitsubway.maxCommits')) loadedLimit = 0;
    gitWatcher?.dispose();
    gitWatcher = undefined;
    void ensureGitWatcher();
    void refreshGraph();
  }));

  void ensureGitWatcher();
  return { treeProvider };
}

export function deactivate(): void {
  gitWatcher?.dispose();
  panel?.dispose();
}

// ─── Webview Panel (Editor Tab) ───────────────────────────────────────────────

function openSubwayPanel(context: vscode.ExtensionContext): void {
  if (panel) {
    panel.reveal(vscode.ViewColumn.One);
    void refreshGraph();
    return;
  }

  panel = vscode.window.createWebviewPanel(
    'gitsubway',
    'GitSubway',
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
  panel.webview.html = buildWebviewHtml(panel.webview);

  panel.webview.onDidReceiveMessage(
    async (msg) => {
      await handleWebviewMessage(msg, panel!.webview);
    },
    undefined,
    context.subscriptions
  );

  panel.onDidDispose(() => {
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
  void refreshGraph();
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
    /* Minimal shell only. The full design system is injected by dist/webview.js. */
    *, *::before, *::after { box-sizing: border-box; }
    html, body, #app { width: 100%; height: 100%; margin: 0; padding: 0; overflow: hidden; }
  </style>
</head>
<body>
  <div id="app"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}

// ─── Graph Loading ─────────────────────────────────────────────

let history: RawCommit[] = [];
let loadedLimit = 0;

async function refreshGraph(append = false): Promise<void> {
  const request = ++generation;
  const repoPath = await getRepoPath();
  if (request !== generation) return;
  const cfg = vscode.workspace.getConfiguration('gitsubway');
  const layout = { rowHeight: cfg.get('rowHeight', 40), laneWidth: cfg.get('laneWidth', 24) };
  const send = (extra: Record<string, unknown>) => {
    if (request !== generation) return;
    postGraph({
      command: 'loadGraph', repos, activeRepoPath: repoPath, layout,
      data: buildTransitGraph([], layout), isDegraded: false, ...extra
    });
  };
  if (!append) treeProvider?.refresh();
  if (!repoPath) return send({ emptyState: 'no-repo', warning: 'No Git repository found in workspace.' });

  try {
    const client = makeClient(repoPath);
    const skip = append ? history.length : 0;
    const limit = append ? 500 : loadedLimit || cfg.get<number>('maxCommits', 1000);
    const result = await client.getCommits({ skip, maxCommits: limit + 1, suppressErrors: true });
    if (result.error) throw new Error(result.error.message);
    if (request !== generation) return;
    const page = result.commits.slice(0, limit);
    const commits = append ? history.concat(page) : page;
    if (append && new Set(commits.map(c => c.hash)).size !== commits.length) {
      return refreshGraph();
    }
    const station = await client.workingTreeStation().catch(err => {
      result.warning = 'Working tree unavailable: ' + String(err);
      return undefined;
    });
    const headBranch = await getHeadBranch(repoPath);
    const aheadBehind = await getAheadBehind(repoPath, headBranch);
    if (request !== generation) return;
    history = commits;
    loadedLimit = skip + limit;
    const data = buildTransitGraph(station ? [station, ...commits] : commits, layout);
    send({
      data, headBranch, aheadBehind, isDegraded: result.isDegraded, warning: result.warning,
      hasMore: result.commits.length > limit || result.isDegraded,
      emptyState: data.totalRows ? null : 'empty-repo'
    });
  } catch (err) {
    send({ warning: String(err), emptyState: 'error' });
  }
}

function postGraph(message: Record<string, unknown>): void {
  lastGraphPayload = message;
  void panel?.webview.postMessage(message);
}

// ─── Webview Message Dispatcher ───────────────────────────────────────────────

async function handleWebviewMessage(
  msg: Record<string, unknown>,
  senderWebview: vscode.Webview
): Promise<void> {
  const repoPath = await getRepoPath();

  if (typeof msg.hash === 'string' && msg.hash !== 'WORKING_TREE' && !history.some(c => c.hash === msg.hash)) return;
  if (msg.repo && msg.repo !== repoPath && msg.command !== 'selectRepo' && msg.command !== 'refresh') return;
  if (msg.hash === 'WORKING_TREE') {
    if (repoPath) await showCommitDiff('WORKING_TREE', undefined, repoPath);
    return;
  }
  switch (msg['command']) {
    case 'loadMore':
      if (lastGraphPayload?.hasMore) await refreshGraph(true);
      break;
    case 'selectRepo':
      if (typeof msg.path === 'string') await selectRepository(msg.path);
      break;
    case 'push':
    case 'pull':
    case 'fetch':
      if (msg.repo === repoPath) await vscode.commands.executeCommand('gitsubway.' + msg.command);
      break;
    case 'ready':
      if (lastGraphPayload) {
        try { senderWebview.postMessage(lastGraphPayload); } catch {}
      }
      await refreshGraph();
      break;

    case 'refresh':
      await selectRepository(undefined, false);
      break;

    case 'initRepo':
      if (!repoPath) await initGitRepository();
      break;

    case 'error':
      console.error('[GitSubway Webview Error]', msg['message'], msg['filename'], msg['lineno']);
      break;

    case 'checkout': {
      const hash = msg['hash'] as string;
      if (hash && repoPath) {
        await runSCMAction(repoPath, async (c) => c.checkout(hash), `Checkout ${hash.slice(0, 8)}`);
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
          await runSCMAction(repoPath, async (c) => c.createBranch(name.trim(), hash), `Branch "${name}"`);
        }
      }
      break;
    }

    case 'resetSoft': {
      const hash = msg['hash'] as string;
      if (hash && repoPath) {
        await runSCMAction(repoPath, async (c) => c.reset(hash, 'soft'), `Reset --soft to ${hash.slice(0, 8)}`);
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
          await runSCMAction(repoPath, async (c) => c.reset(hash, 'hard'), `Reset --hard to ${hash.slice(0, 8)}`);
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

      const commit = history
        .find(c => c.hash === hash || c.shortHash === hash);
      const label = commit ? `${commit.shortHash}: ${commit.subject.slice(0, 40)}` : hash;

      const quickIcons: Record<string, string> = {
        cherryPick: '$(git-pull-request) ',
        revert: '$(history) ',
        merge: '$(git-merge) ',
        createTag: '$(tag) '
      };
      const choice = await vscode.window.showQuickPick([
        ...(['cherryPick', 'revert', 'merge', 'createTag'] as const).map(value => ({ label: (quickIcons[value] ?? '') + actions[value], value })),
        { label: '$(git-commit) Check out', value: 'checkout', description: 'Switch HEAD to this commit' },
        { label: '$(git-branch) New branch here', value: 'createBranch', description: 'Create and checkout a new branch' },
        { label: '$(diff) Diff against parent', value: 'diff', description: 'View changes introduced by this commit' },
        { label: '$(discard) Reset (soft)', value: 'resetSoft', description: 'Move branch pointer keeping working files' },
        { label: '$(warning) Reset (hard)', value: 'resetHard', description: 'Discard all uncommitted changes' },
        { label: '$(copy) Copy short SHA', value: 'copyShort', description: hash.slice(0, 8) },
        { label: '$(copy) Copy full SHA', value: 'copyFull', description: hash },
        { label: '$(milestone) Plan route from here', value: 'journeyFrom', description: 'Use as the route start' }
      ], { placeHolder: label });

      if (!choice) break;

      if (repoPath !== await getRepoPath()) break;
      switch (choice.value) {
        case 'cherryPick':
        case 'revert':
        case 'merge':
        case 'createTag':
          await vscode.commands.executeCommand('gitsubway.' + choice.value, hash);
          break;
        case 'checkout':
          await runSCMAction(repoPath, async (c) => c.checkout(hash), `Checkout ${hash.slice(0, 8)}`);
          break;
        case 'createBranch':
          await vscode.commands.executeCommand('gitsubway.createBranch', hash);
          break;
        case 'diff':
          await showCommitDiff(hash, commit?.parentHashes[0], repoPath);
          break;
        case 'resetSoft':
          await runSCMAction(repoPath, async (c) => c.reset(hash, 'soft'), `Reset --soft to ${hash.slice(0, 8)}`);
          break;
        case 'resetHard': {
          const confirmed = await vscode.window.showWarningMessage(
            `Hard reset to ${hash.slice(0, 8)}?`, { modal: true }, 'Reset (Hard)'
          );
          if (confirmed === 'Reset (Hard)') {
            await runSCMAction(repoPath, async (c) => c.reset(hash, 'hard'), `Reset --hard to ${hash.slice(0, 8)}`);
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

    const diff = hash === 'WORKING_TREE'
      ? await client.workingTreeDiff() || '# No tracked differences. Untracked files are excluded from git diff.'
      : await client.getCommitDiff(hash, parentHash);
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

  const targetPath = folders.length === 1 ? folders[0].uri.fsPath :
    await vscode.window.showQuickPick(folders.map(f => f.uri.fsPath), { placeHolder: 'Initialize Git in which folder?' });
  if (!targetPath) return;
  const client = makeClient(targetPath);
  const result = await client.init();

  if (result.success) {
    vscode.window.showInformationMessage(`GitSubway: Initialized Git repository at ${targetPath}.`);
    await selectRepository(targetPath);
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

async function scanRepos() {
  if (!discovering) {
    const paths = vscode.workspace.workspaceFolders?.map(f => f.uri.fsPath) ?? [];
    discovering = discoverWorkspaceRepos(paths).then(found => { repos = found; })
      .finally(() => { discovering = undefined; });
  }
  await discovering;
}

async function getRepoPath() {
  if (!repos.length) await scanRepos();
  const saved = workspaceState.get<string>('activeRepoPath');
  return saved && repos.includes(saved) ? saved : repos[0];
}

async function selectRepository(requested?: string, prompt = true) {
  await scanRepos();
  const repo = requested ?? (prompt
    ? await vscode.window.showQuickPick(repos, { placeHolder: 'Select repository' })
    : await getRepoPath());
  if ((prompt && !repo) || (repo && !repos.includes(repo))) return;
  history = [];
  loadedLimit = 0;
  generation++;
  lastGraphPayload = null;
  gitWatcher?.dispose();
  gitWatcher = undefined;
  await workspaceState.update('activeRepoPath', repo);
  await ensureGitWatcher();
  await refreshGraph();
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
  repoPath: string,
  action: (client: GitClient) => Promise<{ success: boolean; error?: string }>,
  label: string
): Promise<void> {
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
