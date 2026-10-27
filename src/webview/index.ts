/**
 * GitSubway Webview Client — Full Transit Map Renderer
 *
 * Sandboxed VS Code Webview application. Renders the complete interactive
 * subway-style Git commit visualization.
 *
 * Architecture:
 *   - VirtualScroller: mounts only rows in viewport ±10 overscan for 60 FPS
 *   - SVG Compositor: dual-layer tracks + station nodes with cubic Bezier junctions
 *   - Inspector Drawer: responsive slide-out / overlay commit details panel
 *   - Search Bar: real-time in-memory filtering with dynamic track re-routing
 *   - Journey Planner: select two stations, highlight route with audio chime
 *   - Transit HUD: LED-style status bar showing HEAD + ahead/behind + pop-out tab
 *   - Metro Empty State: interactive onboarding with 1-click git init & demo mode
 *   - Web Audio Synthesizer: zero-byte metropolitan transit chimes
 */

// ─── Types ───────────────────────────────────────────────────────────────────

interface SubwayTrack {
  childHash: string;
  parentHash: string;
  fromLane: number;
  fromRow: number;
  toLane: number;
  toRow: number;
  pathData: string;
  color: string;
  isStash: boolean;
}

interface VisualCommit {
  hash: string;
  shortHash: string;
  parentHashes: string[];
  authorName: string;
  relativeDate: string;
  refs: string[];
  subject: string;
  row: number;
  lane: number;
  color: string;
  stationType: 'normal' | 'merge' | 'branch_tip' | 'stash';
  tracks: SubwayTrack[];
}

interface TransitGraphData {
  commits: VisualCommit[];
  svgWidth: number;
  svgHeight: number;
  totalRows: number;
}

type EmptyStateType = 'no-repo' | 'empty-repo' | 'error' | null;

// ─── VS Code API ─────────────────────────────────────────────────────────────

interface VsCodeApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

let vscodeApi: VsCodeApi | null = null;
try {
  if (typeof acquireVsCodeApi === 'function') {
    vscodeApi = acquireVsCodeApi();
  }
} catch {
  vscodeApi = null;
}

function postToHost(message: Record<string, unknown>): void {
  if (vscodeApi) vscodeApi.postMessage(message);
}

// ─── Design Tokens ────────────────────────────────────────────────────────────

const ROW_HEIGHT = 40;
const LANE_WIDTH = 24;
const STATION_R = 5;
const TRACK_WEIGHT = 2.5;
const OVERSCAN = 10;
const TRACK_COLORS = ['#38BDF8', '#A855F7', '#22C55E', '#F59E0B', '#EC4899', '#06B6D4'];

function laneToX(lane: number): number {
  return STATION_R + lane * LANE_WIDTH;
}
function rowToY(row: number): number {
  return ROW_HEIGHT / 2 + row * ROW_HEIGHT;
}

function computeTrackPath(childRow: number, fromLane: number, parentRow: number, toLane: number): string {
  const x1 = laneToX(fromLane);
  const y1 = rowToY(childRow);
  const x2 = laneToX(toLane);
  const y2 = rowToY(parentRow);
  if (x1 === x2) {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }
  const dy = y2 - y1;
  const cp1x = x1;
  const cp1y = y1 + dy * 0.5;
  const cp2x = x2;
  const cp2y = y1 + dy * 0.5;
  return `M ${x1} ${y1} C ${cp1x} ${cp1y} ${cp2x} ${cp2y} ${x2} ${y2}`;
}

// ─── Web Audio Transit Synthesizer ───────────────────────────────────────────

let audioCtx: AudioContext | null = null;
let soundEnabled = true;

function getAudioContext(): AudioContext | null {
  try {
    if (!audioCtx && typeof window !== 'undefined') {
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxClass) {
        audioCtx = new AudioCtxClass();
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(freq: number, type: OscillatorType, durationSec: number, delaySec = 0, gainLevel = 0.08): void {
  if (!soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const startTime = ctx.currentTime + delaySec;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(gainLevel, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + durationSec);
  } catch {
    // Ignore audio failure
  }
}

function playStationChime(): void {
  playTone(440, 'sine', 0.05, 0, 0.04);
}

function playDepartureChime(): void {
  playTone(587.33, 'triangle', 0.22, 0, 0.09);
  playTone(880, 'triangle', 0.35, 0.16, 0.08);
}

function playArrivalChime(): void {
  playTone(523.25, 'triangle', 0.18, 0, 0.07);
  playTone(659.25, 'triangle', 0.18, 0.12, 0.07);
  playTone(783.99, 'triangle', 0.32, 0.24, 0.08);
}

// ─── State ────────────────────────────────────────────────────────────────────

let allCommits: VisualCommit[] = [];
let filteredCommits: VisualCommit[] = [];
let graphData: TransitGraphData | null = null;
let selectedHash: string | null = null;
let journeySource: string | null = null;
let journeyTarget: string | null = null;
let journeyHashes: Set<string> = new Set();
let searchQuery = '';
let showExpressOnly = false;
let currentEmptyState: EmptyStateType = null;
let isDemoMode = false;

// ─── DOM References ──────────────────────────────────────────────────────────

let svgTrackLayer!: SVGSVGElement;
let stationLayer!: HTMLElement;
let metaList!: HTMLElement;
let viewport!: HTMLElement;
let scrollSpacer!: HTMLElement;
let inspectorDrawer!: HTMLElement;
let inspectorContent!: HTMLElement;
let searchInput!: HTMLInputElement;
let hudBranch!: HTMLElement;
let hudStatus!: HTMLElement;
let exitDemoBtn!: HTMLElement;
let soundBtn!: HTMLElement;
let warningBanner!: HTMLElement;
let journeyPanel!: HTMLElement;
let journeyInfo!: HTMLElement;
let emptyStateContainer!: HTMLElement;

// ─── Initialize ───────────────────────────────────────────────────────────────

function init(): void {
  buildDOM();
  bindEvents();
  postToHost({ command: 'ready' });
}

function buildDOM(): void {
  document.documentElement.style.cssText = 'width:100%;height:100%;margin:0;padding:0;overflow:hidden;';
  document.body.style.cssText = 'width:100%;height:100%;margin:0;padding:0;background:var(--vscode-editor-background);color:var(--vscode-editor-foreground);font-family:var(--vscode-font-family);overflow:hidden;';

  // ── Transit HUD ────────────────────────────────────────────────────────────
  const hud = el('div', 'hud', {
    style: 'display:flex;align-items:center;gap:8px;padding:4px 8px;background:var(--vscode-titleBar-activeBackground,#1e1e2e);border-bottom:1px solid var(--vscode-panel-border,#3c3c3c);height:30px;overflow:hidden;flex-shrink:0;'
  });
  const hudIcon = el('span', '', { style: 'font-size:16px;', textContent: '🚇' });
  const hudLabel = el('span', '', { style: 'font-size:11px;font-weight:700;letter-spacing:.08em;color:#38BDF8;', textContent: 'GITSUBWAY' });
  hudBranch = el('span', 'hud-branch', { style: 'font-size:11px;padding:1px 6px;background:#38BDF822;border:1px solid #38BDF855;border-radius:3px;color:#38BDF8;', textContent: '⬡ detecting…' });
  
  exitDemoBtn = el('button', 'exit-demo-btn', {
    style: 'display:none;background:#A855F733;border:1px solid #A855F7;border-radius:3px;color:#A855F7;font-size:10px;padding:1px 6px;cursor:pointer;',
    textContent: '✕ Exit Demo'
  });
  exitDemoBtn.addEventListener('click', () => {
    isDemoMode = false;
    exitDemoBtn.style.display = 'none';
    postToHost({ command: 'refresh' });
  });

  hudStatus = el('span', 'hud-status', { style: 'font-size:10px;color:var(--vscode-descriptionForeground,#888);margin-left:auto;' });

  // Sound toggle button
  soundBtn = el('button', 'sound-btn', {
    style: 'background:none;border:none;cursor:pointer;color:var(--vscode-foreground);padding:2px 4px;font-size:12px;',
    title: 'Toggle transit chimes',
    textContent: '🔊'
  });
  soundBtn.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    soundBtn.textContent = soundEnabled ? '🔊' : '🔇';
    if (soundEnabled) playStationChime();
  });

  // Pop-out to Editor Tab button
  const popOutBtn = el('button', 'pop-out-btn', {
    style: 'background:none;border:none;cursor:pointer;color:var(--vscode-foreground);padding:2px 4px;font-size:12px;',
    title: 'Open Subway Map in Editor Tab',
    textContent: '↗'
  });
  popOutBtn.addEventListener('click', () => postToHost({ command: 'openEditorTab' }));

  // Refresh button
  const refreshBtn = el('button', 'refresh-btn', {
    style: 'background:none;border:none;cursor:pointer;color:var(--vscode-foreground);padding:2px 4px;font-size:13px;',
    title: 'Refresh transit map',
    textContent: '↻'
  });
  refreshBtn.addEventListener('click', () => {
    if (isDemoMode) {
      isDemoMode = false;
      exitDemoBtn.style.display = 'none';
    }
    postToHost({ command: 'refresh' });
  });

  append(hud, hudIcon, hudLabel, hudBranch, exitDemoBtn, hudStatus, soundBtn, popOutBtn, refreshBtn);

  // ── Search + Express Toolbar ───────────────────────────────────────────────
  const toolbar = el('div', 'toolbar', {
    style: 'display:flex;align-items:center;gap:6px;padding:4px 8px;border-bottom:1px solid var(--vscode-panel-border,#3c3c3c);background:var(--vscode-sideBar-background,#181825);flex-shrink:0;'
  });
  searchInput = el('input', 'search-input', {
    type: 'text',
    placeholder: '🔍  Filter branch, author, SHA, message…',
    style: 'flex:1;background:var(--vscode-input-background,#1e1e2e);color:var(--vscode-input-foreground);border:1px solid var(--vscode-input-border,#3c3c3c);border-radius:4px;padding:3px 8px;font-size:12px;outline:none;'
  }) as HTMLInputElement;
  searchInput.addEventListener('input', onSearch);

  const expressToggle = el('button', 'express-toggle', {
    title: 'Toggle Express (Milestones & Merges) vs Local view',
    style: 'background:none;border:1px solid #3c3c3c;border-radius:4px;padding:3px 8px;font-size:11px;cursor:pointer;color:var(--vscode-foreground);white-space:nowrap;',
    textContent: '⚡ Express'
  });
  expressToggle.addEventListener('click', () => {
    showExpressOnly = !showExpressOnly;
    expressToggle.style.background = showExpressOnly ? '#38BDF822' : 'none';
    expressToggle.style.borderColor = showExpressOnly ? '#38BDF8' : '#3c3c3c';
    expressToggle.style.color = showExpressOnly ? '#38BDF8' : 'var(--vscode-foreground)';
    applyFilter();
    renderGraph();
  });

  const clearJourneyBtn = el('button', 'clear-journey', {
    title: 'Clear journey planner',
    style: 'background:none;border:1px solid #3c3c3c;border-radius:4px;padding:3px 8px;font-size:11px;cursor:pointer;color:var(--vscode-foreground);display:none;',
    textContent: '🗺 Clear Route'
  });
  clearJourneyBtn.addEventListener('click', clearJourney);
  append(toolbar, searchInput, expressToggle, clearJourneyBtn);

  // ── Warning Banner ─────────────────────────────────────────────────────────
  warningBanner = el('div', 'warning-banner', {
    style: 'display:none;padding:5px 12px;background:#F59E0B22;border-bottom:1px solid #F59E0B44;font-size:11px;color:#F59E0B;flex-shrink:0;'
  });

  // ── Journey Info ───────────────────────────────────────────────────────────
  journeyPanel = el('div', 'journey-panel', {
    style: 'display:none;padding:5px 12px;background:#A855F722;border-bottom:1px solid #A855F744;font-size:11px;color:#A855F7;flex-shrink:0;align-items:center;gap:8px;'
  });
  journeyInfo = el('span', 'journey-info', {});
  append(journeyPanel, journeyInfo);

  // ── Main Viewport Area ─────────────────────────────────────────────────────
  const mainArea = el('div', 'main-area', {
    style: 'display:flex;flex:1;overflow:hidden;position:relative;'
  });

  viewport = el('div', 'viewport', {
    style: 'flex:1;overflow-y:auto;overflow-x:auto;position:relative;scroll-behavior:auto;'
  });
  viewport.addEventListener('scroll', onScroll, { passive: true });

  // SVG track layer
  svgTrackLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGSVGElement;
  svgTrackLayer.id = 'svg-tracks';
  svgTrackLayer.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none;';

  // Station layer
  stationLayer = el('div', 'station-layer', {
    style: 'position:absolute;top:0;left:0;pointer-events:auto;'
  });

  // Meta row list
  metaList = el('div', 'meta-list', {
    style: 'position:absolute;top:0;pointer-events:auto;'
  });

  // Scroll spacer
  scrollSpacer = el('div', 'scroll-spacer', {
    style: 'position:absolute;top:0;left:0;width:1px;'
  });

  // Empty State Container
  emptyStateContainer = el('div', 'empty-state-container', {
    style: 'display:none;position:absolute;top:0;left:0;right:0;bottom:0;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;background:var(--vscode-editor-background);z-index:50;'
  });

  viewport.appendChild(scrollSpacer);
  viewport.appendChild(svgTrackLayer);
  viewport.appendChild(stationLayer);
  viewport.appendChild(metaList);
  viewport.appendChild(emptyStateContainer);

  // ── Responsive Inspector Drawer ────────────────────────────────────────────
  inspectorDrawer = el('div', 'inspector-drawer', {
    style: 'width:0;min-width:0;overflow:hidden;transition:width .22s cubic-bezier(.4,0,.2,1);background:var(--vscode-sideBar-background,#181825);border-left:1px solid var(--vscode-panel-border,#3c3c3c);display:flex;flex-direction:column;flex-shrink:0;'
  });
  const inspectorHeader = el('div', '', {
    style: 'display:flex;align-items:center;padding:8px 12px;border-bottom:1px solid var(--vscode-panel-border,#3c3c3c);'
  });
  const inspectorTitle = el('span', '', { textContent: 'STATION DETAILS', style: 'font-size:10px;font-weight:700;letter-spacing:.1em;color:var(--vscode-descriptionForeground,#888);flex:1;' });
  const closeBtn = el('button', 'close-inspector', {
    textContent: '✕',
    style: 'background:none;border:none;cursor:pointer;color:var(--vscode-foreground);font-size:13px;padding:0 2px;'
  });
  closeBtn.addEventListener('click', closeInspector);
  append(inspectorHeader, inspectorTitle, closeBtn);
  inspectorContent = el('div', 'inspector-content', {
    style: 'flex:1;overflow-y:auto;padding:12px;font-size:12px;line-height:1.6;'
  });
  append(inspectorDrawer, inspectorHeader, inspectorContent);

  append(mainArea, viewport, inspectorDrawer);

  // ── Root Assembly ──────────────────────────────────────────────────────────
  const root = el('div', 'root', {
    style: 'display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden;'
  });
  append(root, hud, toolbar, warningBanner, journeyPanel, mainArea);
  
  const appContainer = document.getElementById('app');
  if (appContainer) {
    appContainer.innerHTML = '';
    appContainer.style.cssText = 'width:100%;height:100%;display:flex;flex-direction:column;overflow:hidden;';
    appContainer.appendChild(root);
  } else {
    document.body.appendChild(root);
  }
}

function bindEvents(): void {
  window.addEventListener('message', onMessage);
  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('resize', () => {
    if (graphData && !currentEmptyState) renderGraph();
  });
  window.addEventListener('error', (e) => {
    postToHost({ command: 'error', message: e.message, filename: e.filename, lineno: e.lineno });
  });
}

// ─── Message Handling ─────────────────────────────────────────────────────────

function onMessage(event: MessageEvent): void {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  switch (msg.command) {
    case 'loadGraph':
      loadGraph(
        msg.data as TransitGraphData,
        msg.isDegraded as boolean,
        msg.warning as string | undefined,
        msg.headBranch as string | undefined,
        msg.aheadBehind as string | undefined,
        msg.emptyState as EmptyStateType | undefined
      );
      break;
    case 'updateHUD':
      updateHUD(msg.headBranch as string, msg.aheadBehind as string);
      break;
    case 'loading':
      showLoadingState();
      break;
    case 'startJourney':
      if (typeof msg.hash === 'string') {
        journeySource = msg.hash;
        journeyPanel.style.display = 'flex';
        journeyInfo.textContent = `🚉 From: ${msg.hash.slice(0, 8)} — Alt+click a destination station`;
      }
      break;
  }
}

function loadGraph(
  data: TransitGraphData,
  _degraded: boolean,
  warning?: string,
  headBranch?: string,
  aheadBehind?: string,
  emptyState?: EmptyStateType
): void {
  if (isDemoMode) return;

  currentEmptyState = emptyState ?? (data.commits.length === 0 ? 'no-repo' : null);
  graphData = data;
  allCommits = data.commits;
  selectedHash = null;
  journeySource = null;
  journeyTarget = null;
  journeyHashes = new Set();

  if (headBranch) {
    updateHUD(headBranch, aheadBehind ?? '');
  } else if (currentEmptyState) {
    hudBranch.textContent = '⬡ no repository';
    hudStatus.textContent = '0 stops';
  }

  if (warning && !currentEmptyState) {
    warningBanner.textContent = `⚠ ${warning}`;
    warningBanner.style.display = 'block';
  } else {
    warningBanner.style.display = 'none';
  }

  if (currentEmptyState) {
    renderEmptyState(currentEmptyState, warning);
    return;
  }

  hideEmptyState();
  applyFilter();
  renderGraph();
}

function updateHUD(branch: string, aheadBehind: string): void {
  hudBranch.textContent = `⬡ ${branch}`;
  hudStatus.textContent = aheadBehind || `${allCommits.length} stops`;
}

function showLoadingState(): void {
  hideEmptyState();
  if (metaList) metaList.innerHTML = '<div style="padding:24px;color:#888;font-size:12px;">⏳ Laying down subway rails…</div>';
  if (svgTrackLayer) svgTrackLayer.innerHTML = '';
  if (stationLayer) stationLayer.innerHTML = '';
}

// ─── Metro Empty State & Interactive Demo ────────────────────────────────────

function renderEmptyState(type: EmptyStateType, warningMsg?: string): void {
  emptyStateContainer.style.display = 'flex';
  svgTrackLayer.innerHTML = '';
  stationLayer.innerHTML = '';
  metaList.innerHTML = '';
  scrollSpacer.style.height = '0';

  const isNoRepo = type === 'no-repo';
  const title = isNoRepo ? 'CENTRAL STATION — NO TRACKS DETECTED' : 'LINE UNDER CONSTRUCTION';
  const desc = isNoRepo
    ? (warningMsg || 'This workspace is not currently a Git repository. Initialize Git or explore our interactive transit demonstration.')
    : 'Git repository detected, but no commits have been laid down yet. Create your first commit to visualize your subway network.';

  emptyStateContainer.innerHTML = `
    <div style="font-size:42px;margin-bottom:12px;animation:pulse 2s infinite;">🚇</div>
    <div style="font-size:14px;font-weight:700;letter-spacing:.08em;color:#38BDF8;margin-bottom:8px;">${title}</div>
    <div style="font-size:12px;color:var(--vscode-descriptionForeground,#888);max-width:360px;line-height:1.5;margin-bottom:20px;">${escapeHtml(desc)}</div>
    <div style="display:flex;flex-direction:column;gap:10px;width:100%;max-width:280px;" id="empty-state-actions">
      <button data-action="init" style="${actionBtnStyle('#38BDF8')}font-weight:600;padding:8px 12px;text-align:center;">🚀 Initialize Git Repository</button>
      <button data-action="demo" style="${actionBtnStyle('#A855F7')}font-weight:600;padding:8px 12px;text-align:center;">🗺 Explore Interactive Demo Map</button>
      <button data-action="retry" style="${actionBtnStyle('#22C55E')}padding:8px 12px;text-align:center;">↻ Retry Detection</button>
    </div>
  `;

  const actions = emptyStateContainer.querySelector('#empty-state-actions');
  if (actions) {
    actions.querySelector('button[data-action="init"]')?.addEventListener('click', () => {
      postToHost({ command: 'initRepo' });
      playDepartureChime();
    });
    actions.querySelector('button[data-action="demo"]')?.addEventListener('click', () => {
      loadDemoDataset();
      playDepartureChime();
    });
    actions.querySelector('button[data-action="retry"]')?.addEventListener('click', () => {
      postToHost({ command: 'refresh' });
    });
  }
}

function hideEmptyState(): void {
  emptyStateContainer.style.display = 'none';
}

function loadDemoDataset(): void {
  isDemoMode = true;
  currentEmptyState = null;
  hideEmptyState();
  exitDemoBtn.style.display = 'inline-block';
  warningBanner.style.display = 'none';

  const demoData = generateDemoTransitData();
  graphData = demoData;
  allCommits = demoData.commits;
  selectedHash = null;
  journeySource = null;
  journeyTarget = null;
  journeyHashes = new Set();

  hudBranch.textContent = '⬡ demo-network';
  hudStatus.textContent = `${allCommits.length} stops · 4 lines`;

  applyFilter();
  renderGraph();
}

function generateDemoTransitData(): TransitGraphData {
  const c: VisualCommit[] = [
    {
      hash: 'f01a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f50',
      shortHash: 'f01a8b9',
      parentHashes: ['e90b8a7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f10', 'd87c6b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d90'],
      authorName: 'Ada Lovelace',
      relativeDate: '1 hour ago',
      refs: ['tag: v1.1.0', 'origin/main', 'HEAD -> main'],
      subject: 'release: v1.1.0 metropolitan release with passkeys & subway audio',
      row: 0,
      lane: 0,
      color: TRACK_COLORS[0],
      stationType: 'merge',
      tracks: [
        { childHash: 'f01a8b9', parentHash: 'e90b8a7', fromLane: 0, fromRow: 0, toLane: 0, toRow: 1, pathData: computeTrackPath(0, 0, 1, 0), color: TRACK_COLORS[0], isStash: false },
        { childHash: 'f01a8b9', parentHash: 'd87c6b5', fromLane: 0, fromRow: 0, toLane: 1, toRow: 2, pathData: computeTrackPath(0, 0, 2, 1), color: TRACK_COLORS[4], isStash: false }
      ]
    },
    {
      hash: 'e90b8a7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f10',
      shortHash: 'e90b8a7',
      parentHashes: ['c76b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d9080'],
      authorName: 'Ada Lovelace',
      relativeDate: '4 hours ago',
      refs: [],
      subject: 'docs: add interactive journey planner guide',
      row: 1,
      lane: 0,
      color: TRACK_COLORS[0],
      stationType: 'normal',
      tracks: [
        { childHash: 'e90b8a7', parentHash: 'c76b5a4', fromLane: 0, fromRow: 1, toLane: 0, toRow: 3, pathData: computeTrackPath(1, 0, 3, 0), color: TRACK_COLORS[0], isStash: false }
      ]
    },
    {
      hash: 'd87c6b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d90',
      shortHash: 'd87c6b5',
      parentHashes: ['b65a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d908070'],
      authorName: 'John von Neumann',
      relativeDate: '6 hours ago',
      refs: ['hotfix/perf'],
      subject: 'perf(parser): zero-allocation ASCII record stream ingest',
      row: 2,
      lane: 1,
      color: TRACK_COLORS[4],
      stationType: 'branch_tip',
      tracks: [
        { childHash: 'd87c6b5', parentHash: 'b65a4f3', fromLane: 1, fromRow: 2, toLane: 1, toRow: 5, pathData: computeTrackPath(2, 1, 5, 1), color: TRACK_COLORS[4], isStash: false }
      ]
    },
    {
      hash: 'c76b5a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d9080',
      shortHash: 'c76b5a4',
      parentHashes: ['a54f3e2d1c0b9a8f7e6d5c4b3a2f1e0d90807060', '943e2d1c0b9a8f7e6d5c4b3a2f1e0d9080706050'],
      authorName: 'Ada Lovelace',
      relativeDate: '10 hours ago',
      refs: [],
      subject: 'merge: feature/transit-ui into main',
      row: 3,
      lane: 0,
      color: TRACK_COLORS[0],
      stationType: 'merge',
      tracks: [
        { childHash: 'c76b5a4', parentHash: 'a54f3e2', fromLane: 0, fromRow: 3, toLane: 0, toRow: 7, pathData: computeTrackPath(3, 0, 7, 0), color: TRACK_COLORS[0], isStash: false },
        { childHash: 'c76b5a4', parentHash: '943e2d1', fromLane: 0, fromRow: 3, toLane: 2, toRow: 4, pathData: computeTrackPath(3, 0, 4, 2), color: TRACK_COLORS[2], isStash: false }
      ]
    },
    {
      hash: '943e2d1c0b9a8f7e6d5c4b3a2f1e0d9080706050',
      shortHash: '943e2d1',
      parentHashes: ['832d1c0b9a8f7e6d5c4b3a2f1e0d908070605040'],
      authorName: 'Claude Shannon',
      relativeDate: '14 hours ago',
      refs: ['feature/transit-ui'],
      subject: 'feat(ui): LED status HUD and audio chime feedback',
      row: 4,
      lane: 2,
      color: TRACK_COLORS[2],
      stationType: 'branch_tip',
      tracks: [
        { childHash: '943e2d1', parentHash: '832d1c0', fromLane: 2, fromRow: 4, toLane: 2, toRow: 6, pathData: computeTrackPath(4, 2, 6, 2), color: TRACK_COLORS[2], isStash: false }
      ]
    },
    {
      hash: 'b65a4f3e2d1c0b9a8f7e6d5c4b3a2f1e0d908070',
      shortHash: 'b65a4f3',
      parentHashes: ['a54f3e2d1c0b9a8f7e6d5c4b3a2f1e0d90807060'],
      authorName: 'John von Neumann',
      relativeDate: '16 hours ago',
      refs: [],
      subject: 'test(parser): 5000 commit stress benchmark suite',
      row: 5,
      lane: 1,
      color: TRACK_COLORS[4],
      stationType: 'normal',
      tracks: [
        { childHash: 'b65a4f3', parentHash: 'a54f3e2', fromLane: 1, fromRow: 5, toLane: 0, toRow: 7, pathData: computeTrackPath(5, 1, 7, 0), color: TRACK_COLORS[4], isStash: false }
      ]
    },
    {
      hash: '832d1c0b9a8f7e6d5c4b3a2f1e0d908070605040',
      shortHash: '832d1c0',
      parentHashes: ['721c0b9a8f7e6d5c4b3a2f1e0d90807060504030'],
      authorName: 'Claude Shannon',
      relativeDate: '18 hours ago',
      refs: [],
      subject: 'feat(geometry): cubic Bezier rail curves with vertical transitions',
      row: 6,
      lane: 2,
      color: TRACK_COLORS[2],
      stationType: 'normal',
      tracks: [
        { childHash: '832d1c0', parentHash: '721c0b9', fromLane: 2, fromRow: 6, toLane: 2, toRow: 8, pathData: computeTrackPath(6, 2, 8, 2), color: TRACK_COLORS[2], isStash: false }
      ]
    },
    {
      hash: 'a54f3e2d1c0b9a8f7e6d5c4b3a2f1e0d90807060',
      shortHash: 'a54f3e2',
      parentHashes: ['610b9a8f7e6d5c4b3a2f1e0d9080706050403020', '509a8f7e6d5c4b3a2f1e0d908070605040302010'],
      authorName: 'Ada Lovelace',
      relativeDate: '20 hours ago',
      refs: ['tag: v1.0.0'],
      subject: 'merge: feature/auth into main',
      row: 7,
      lane: 0,
      color: TRACK_COLORS[0],
      stationType: 'merge',
      tracks: [
        { childHash: 'a54f3e2', parentHash: '610b9a8', fromLane: 0, fromRow: 7, toLane: 0, toRow: 10, pathData: computeTrackPath(7, 0, 10, 0), color: TRACK_COLORS[0], isStash: false },
        { childHash: 'a54f3e2', parentHash: '509a8f7', fromLane: 0, fromRow: 7, toLane: 1, toRow: 9, pathData: computeTrackPath(7, 0, 9, 1), color: TRACK_COLORS[1], isStash: false }
      ]
    },
    {
      hash: '721c0b9a8f7e6d5c4b3a2f1e0d90807060504030',
      shortHash: '721c0b9',
      parentHashes: ['610b9a8f7e6d5c4b3a2f1e0d9080706050403020'],
      authorName: 'Claude Shannon',
      relativeDate: '1 day ago',
      refs: [],
      subject: 'feat(render): SVG station markers and interchange double-rings',
      row: 8,
      lane: 2,
      color: TRACK_COLORS[2],
      stationType: 'normal',
      tracks: [
        { childHash: '721c0b9', parentHash: '610b9a8', fromLane: 2, fromRow: 8, toLane: 0, toRow: 10, pathData: computeTrackPath(8, 2, 10, 0), color: TRACK_COLORS[2], isStash: false }
      ]
    },
    {
      hash: '509a8f7e6d5c4b3a2f1e0d908070605040302010',
      shortHash: '509a8f7',
      parentHashes: ['4f8a8f7e6d5c4b3a2f1e0d908070605040302010'],
      authorName: 'Margaret Hamilton',
      relativeDate: '1 day ago',
      refs: ['feature/auth'],
      subject: 'feat(auth): passkey & biometric authentication protocol',
      row: 9,
      lane: 1,
      color: TRACK_COLORS[1],
      stationType: 'branch_tip',
      tracks: [
        { childHash: '509a8f7', parentHash: '4f8a8f7', fromLane: 1, fromRow: 9, toLane: 1, toRow: 11, pathData: computeTrackPath(9, 1, 11, 1), color: TRACK_COLORS[1], isStash: false }
      ]
    },
    {
      hash: '610b9a8f7e6d5c4b3a2f1e0d9080706050403020',
      shortHash: '610b9a8',
      parentHashes: ['3e7a8f7e6d5c4b3a2f1e0d908070605040302010'],
      authorName: 'Alan Turing',
      relativeDate: '2 days ago',
      refs: [],
      subject: 'refactor(core): buffer safety limit and fallback mechanism',
      row: 10,
      lane: 0,
      color: TRACK_COLORS[0],
      stationType: 'normal',
      tracks: [
        { childHash: '610b9a8', parentHash: '3e7a8f7', fromLane: 0, fromRow: 10, toLane: 0, toRow: 12, pathData: computeTrackPath(10, 0, 12, 0), color: TRACK_COLORS[0], isStash: false }
      ]
    },
    {
      hash: '4f8a8f7e6d5c4b3a2f1e0d908070605040302010',
      shortHash: '4f8a8f7',
      parentHashes: ['3e7a8f7e6d5c4b3a2f1e0d908070605040302010'],
      authorName: 'Margaret Hamilton',
      relativeDate: '2 days ago',
      refs: [],
      subject: 'feat(auth): add OAuth2 provider integration',
      row: 11,
      lane: 1,
      color: TRACK_COLORS[1],
      stationType: 'normal',
      tracks: [
        { childHash: '4f8a8f7', parentHash: '3e7a8f7', fromLane: 1, fromRow: 11, toLane: 0, toRow: 12, pathData: computeTrackPath(11, 1, 12, 0), color: TRACK_COLORS[1], isStash: false }
      ]
    },
    {
      hash: '3e7a8f7e6d5c4b3a2f1e0d908070605040302010',
      shortHash: '3e7a8f7',
      parentHashes: ['2d6a8f7e6d5c4b3a2f1e0d908070605040302010'],
      authorName: 'Grace Hopper',
      relativeDate: '3 days ago',
      refs: [],
      subject: 'docs: metro transit DAG mapping architecture specification',
      row: 12,
      lane: 0,
      color: TRACK_COLORS[0],
      stationType: 'normal',
      tracks: [
        { childHash: '3e7a8f7', parentHash: '2d6a8f7', fromLane: 0, fromRow: 12, toLane: 0, toRow: 13, pathData: computeTrackPath(12, 0, 13, 0), color: TRACK_COLORS[0], isStash: false }
      ]
    },
    {
      hash: '2d6a8f7e6d5c4b3a2f1e0d908070605040302010',
      shortHash: '2d6a8f7',
      parentHashes: [],
      authorName: 'Ada Lovelace',
      relativeDate: '4 days ago',
      refs: [],
      subject: 'feat: initial architecture foundation and zero-dependency core',
      row: 13,
      lane: 0,
      color: TRACK_COLORS[0],
      stationType: 'normal',
      tracks: []
    }
  ];

  return {
    commits: c,
    svgWidth: 120,
    svgHeight: c.length * ROW_HEIGHT,
    totalRows: c.length
  };
}

// ─── Filtering ────────────────────────────────────────────────────────────────

function applyFilter(): void {
  const q = searchQuery.toLowerCase().trim();

  filteredCommits = allCommits.filter(c => {
    if (showExpressOnly && c.stationType === 'normal') return false;
    if (!q) return true;
    return (
      c.shortHash.toLowerCase().includes(q) ||
      c.hash.toLowerCase().includes(q) ||
      c.subject.toLowerCase().includes(q) ||
      c.authorName.toLowerCase().includes(q) ||
      c.refs.some(r => r.toLowerCase().includes(q))
    );
  });
}

function onSearch(e: Event): void {
  searchQuery = (e.target as HTMLInputElement).value;
  applyFilter();
  renderGraph();
}

// ─── Graph Rendering ──────────────────────────────────────────────────────────

function renderGraph(): void {
  if (currentEmptyState) {
    renderEmptyState(currentEmptyState);
    return;
  }
  hideEmptyState();

  if (!graphData) return;

  const commits = filteredCommits;
  if (commits.length === 0) {
    metaList.innerHTML = '<div style="padding:24px 12px;color:#888;font-size:12px;">No commits match your filter.</div>';
    svgTrackLayer.innerHTML = '';
    stationLayer.innerHTML = '';
    scrollSpacer.style.height = '0';
    return;
  }

  // Compute geometry
  const svgWidth = graphData.svgWidth || 200;
  const totalH = commits.length * ROW_HEIGHT;
  const metaLeft = svgWidth + 8;
  const viewW = viewport.clientWidth || 600;
  const metaW = Math.max(viewW - metaLeft - 8, 200);

  // Resize scroll space
  scrollSpacer.style.height = `${totalH}px`;
  scrollSpacer.style.width = `${viewW}px`;

  // Resize SVG
  svgTrackLayer.setAttribute('width', String(svgWidth));
  svgTrackLayer.setAttribute('height', String(totalH));
  svgTrackLayer.style.width = `${svgWidth}px`;
  svgTrackLayer.style.height = `${totalH}px`;

  // Build complete SVG track paths
  renderSVGTracks(commits, svgWidth, totalH);

  // Position station + meta layers
  stationLayer.style.left = '0';
  metaList.style.left = `${metaLeft}px`;
  metaList.style.width = `${metaW}px`;

  renderVirtualRows(commits, svgWidth, metaW);
}

function renderSVGTracks(commits: VisualCommit[], _svgWidth: number, _totalH: number): void {
  const hashToDisplayRow = new Map<string, number>();
  commits.forEach((c, idx) => hashToDisplayRow.set(c.hash, idx));

  const isFiltered = commits.length !== allCommits.length;
  const paths: string[] = [];

  for (let i = 0; i < commits.length; i++) {
    const commit = commits[i];
    for (const track of commit.tracks) {
      const parentDisplayRow = hashToDisplayRow.get(track.parentHash);
      if (parentDisplayRow === undefined) continue;

      const isHighlighted = journeyHashes.size > 0 &&
        journeyHashes.has(track.childHash) &&
        journeyHashes.has(track.parentHash);
      const opacity = journeyHashes.size > 0 && !isHighlighted ? '0.15' : '1';
      const dashArray = track.isStash ? '4 3' : 'none';
      const strokeW = isHighlighted ? TRACK_WEIGHT + 1.5 : TRACK_WEIGHT;

      let d = track.pathData;
      if (isFiltered) {
        d = computeTrackPath(i, track.fromLane, parentDisplayRow, track.toLane);
      }

      paths.push(
        `<path d="${d}" stroke="${track.color}" stroke-width="${strokeW}" ` +
        `fill="none" stroke-linecap="round" stroke-dasharray="${dashArray}" opacity="${opacity}"/>`
      );
    }
  }

  svgTrackLayer.innerHTML = paths.join('\n');
}

function renderVirtualRows(commits: VisualCommit[], _svgWidth: number, _metaW: number): void {
  const scrollTop = viewport.scrollTop;
  const viewH = viewport.clientHeight || 600;
  const startRow = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const endRow = Math.min(commits.length - 1, Math.ceil((scrollTop + viewH) / ROW_HEIGHT) + OVERSCAN);

  const stationFrags: string[] = [];
  const metaFrags: string[] = [];

  for (let i = startRow; i <= endRow; i++) {
    const commit = commits[i];
    if (!commit) continue;

    const cx = laneToX(commit.lane);
    const cy = rowToY(i);
    const isSelected = commit.hash === selectedHash;
    const inJourney = journeyHashes.has(commit.hash);
    const isJourneySource = commit.hash === journeySource;
    const isJourneyTarget = commit.hash === journeyTarget;
    const dimmed = journeyHashes.size > 0 && !inJourney;

    // Station node SVG
    stationFrags.push(renderStation(commit, i, cx, cy, isSelected, dimmed, isJourneySource, isJourneyTarget));

    // Meta row
    metaFrags.push(renderMetaRow(commit, i, isSelected, dimmed, inJourney));
  }

  stationLayer.innerHTML = stationFrags.join('');
  metaList.innerHTML = metaFrags.join('');

  bindRowEvents();
}

function renderStation(
  commit: VisualCommit,
  displayRow: number,
  cx: number,
  cy: number,
  isSelected: boolean,
  dimmed: boolean,
  isSource: boolean,
  isTarget: boolean
): string {
  const top = cy - STATION_R;
  const left = cx - STATION_R;
  const d = STATION_R * 2;
  const opacity = dimmed ? '0.2' : '1';

  if (commit.stationType === 'merge') {
    return (
      `<svg data-hash="${commit.hash}" data-row="${displayRow}" style="position:absolute;top:${top - STATION_R}px;left:${left - STATION_R}px;width:${d + d}px;height:${d + d}px;cursor:pointer;opacity:${opacity}" xmlns="http://www.w3.org/2000/svg">` +
      `<circle cx="${STATION_R * 2}" cy="${STATION_R * 2}" r="${STATION_R + 3}" stroke="${commit.color}" stroke-width="1.5" fill="none"/>` +
      `<circle cx="${STATION_R * 2}" cy="${STATION_R * 2}" r="${STATION_R}" fill="${commit.color}" stroke="${isSelected ? '#fff' : commit.color}" stroke-width="${isSelected ? 2 : 0}"/>` +
      `</svg>`
    );
  }

  if (commit.stationType === 'branch_tip') {
    return (
      `<svg data-hash="${commit.hash}" data-row="${displayRow}" style="position:absolute;top:${top - 3}px;left:${left - 2}px;width:${d + 4}px;height:${d + 6}px;cursor:pointer;opacity:${opacity}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect x="1" y="1" width="${d + 1}" height="${d + 4}" rx="${STATION_R + 1}" fill="${commit.color}" stroke="${isSelected ? '#fff' : 'none'}" stroke-width="2"/>` +
      `</svg>`
    );
  }

  if (commit.stationType === 'stash') {
    const s = STATION_R + 2;
    return (
      `<svg data-hash="${commit.hash}" data-row="${displayRow}" style="position:absolute;top:${cy - s}px;left:${cx - s}px;width:${s * 2}px;height:${s * 2}px;cursor:pointer;opacity:${opacity}" xmlns="http://www.w3.org/2000/svg">` +
      `<polygon points="${s},0 ${s * 2},${s} ${s},${s * 2} 0,${s}" fill="${commit.color}" opacity="0.7" stroke="${commit.color}" stroke-width="1" stroke-dasharray="3 2"/>` +
      `</svg>`
    );
  }

  const fillColor = (isSource || isTarget) ? '#fff' : commit.color;
  const strokeColor = (isSource || isTarget) ? commit.color : (isSelected ? '#fff' : commit.color);
  const strokeW = isSelected ? 2.5 : (isSource || isTarget) ? 2.5 : 0;
  const r = isSource || isTarget ? STATION_R + 2 : STATION_R;

  return (
    `<svg data-hash="${commit.hash}" data-row="${displayRow}" style="position:absolute;top:${cy - r - 1}px;left:${cx - r - 1}px;width:${(r + 1) * 2}px;height:${(r + 1) * 2}px;cursor:pointer;opacity:${opacity}" xmlns="http://www.w3.org/2000/svg">` +
    `<circle cx="${r + 1}" cy="${r + 1}" r="${r}" fill="${fillColor}" stroke="${strokeColor}" stroke-width="${strokeW}"/>` +
    `</svg>`
  );
}

function renderMetaRow(
  commit: VisualCommit,
  displayRow: number,
  isSelected: boolean,
  dimmed: boolean,
  inJourney: boolean
): string {
  const top = displayRow * ROW_HEIGHT;
  const bg = isSelected
    ? 'background:var(--vscode-list-activeSelectionBackground,#2a2d4a);'
    : inJourney
      ? 'background:#A855F715;'
      : '';
  const opacity = dimmed ? 'opacity:0.25;' : '';

  const badges = commit.refs.map(ref => {
    let badgeColor = '#38BDF8';
    let badgeText = ref;
    if (ref.startsWith('tag:')) {
      badgeColor = '#F59E0B';
      badgeText = ref.replace('tag: ', '🏷 ');
    } else if (ref.startsWith('HEAD')) {
      badgeColor = '#22C55E';
      badgeText = ref;
    } else if (ref.startsWith('origin/') || ref.includes('refs/remotes')) {
      badgeColor = '#EC4899';
    }
    return `<span style="display:inline-block;margin-right:4px;padding:0 5px;background:${badgeColor}22;border:1px solid ${badgeColor}55;border-radius:3px;color:${badgeColor};font-size:10px;white-space:nowrap;max-width:110px;overflow:hidden;text-overflow:ellipsis;" title="${escapeHtml(ref)}">${escapeHtml(badgeText)}</span>`;
  }).join('');

  return (
    `<div data-hash="${commit.hash}" data-row="${displayRow}" ` +
    `style="position:absolute;top:${top}px;left:0;right:0;height:${ROW_HEIGHT}px;display:flex;flex-direction:column;justify-content:center;padding:0 8px;cursor:pointer;border-radius:4px;` +
    `${bg}${opacity}box-sizing:border-box;" class="meta-row">` +
    `<div style="display:flex;align-items:center;gap:6px;overflow:hidden;">` +
    `<span style="font-family:monospace;font-size:10px;color:#888;flex-shrink:0;">${escapeHtml(commit.shortHash)}</span>` +
    `${badges}` +
    `<span style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;" title="${escapeHtml(commit.subject)}">${escapeHtml(commit.subject)}</span>` +
    `</div>` +
    `<div style="display:flex;gap:8px;font-size:10px;color:var(--vscode-descriptionForeground,#888);margin-top:2px;">` +
    `<span>👤 ${escapeHtml(commit.authorName)}</span>` +
    `<span>🕐 ${escapeHtml(commit.relativeDate)}</span>` +
    `</div>` +
    `</div>`
  );
}

function bindRowEvents(): void {
  for (const item of stationLayer.querySelectorAll('svg[data-hash]')) {
    item.addEventListener('click', onCommitClick);
    item.addEventListener('contextmenu', onCommitContextMenu);
  }
  for (const item of metaList.querySelectorAll('.meta-row')) {
    item.addEventListener('click', onCommitClick);
    item.addEventListener('dblclick', onCommitDblClick);
    item.addEventListener('contextmenu', onCommitContextMenu);
  }
}

// ─── Interactions ─────────────────────────────────────────────────────────────

function onScroll(): void {
  if (!graphData || filteredCommits.length === 0 || currentEmptyState) return;
  renderVirtualRows(filteredCommits, graphData.svgWidth, parseInt(metaList.style.width) || 300);
}

function onCommitClick(e: Event): void {
  e.stopPropagation();
  const target = (e.currentTarget as HTMLElement);
  const hash = target.dataset['hash'];
  if (!hash) return;

  const commit = allCommits.find(c => c.hash === hash);
  if (!commit) return;

  // Journey planner with Alt key
  if ((e as MouseEvent).altKey) {
    if (!journeySource) {
      journeySource = hash;
      journeyPanel.style.display = 'flex';
      journeyInfo.textContent = `🚉 From: ${commit.shortHash} — select destination (Alt+click)`;
      playStationChime();
    } else if (!journeyTarget) {
      journeyTarget = hash;
      computeJourney();
    }
    return;
  }

  // Normal click
  playStationChime();
  selectedHash = hash;
  openInspector(commit);
  renderGraph();
}

function onCommitDblClick(e: Event): void {
  e.stopPropagation();
  const hash = (e.currentTarget as HTMLElement).dataset['hash'];
  if (!hash) return;
  const commit = allCommits.find(c => c.hash === hash);
  if (!commit || !commit.parentHashes.length) return;
  playDepartureChime();
  postToHost({ command: 'diff', hash: commit.hash, parentHash: commit.parentHashes[0] });
}

function onCommitContextMenu(e: Event): void {
  e.preventDefault();
  const hash = (e.currentTarget as HTMLElement).dataset['hash'];
  if (!hash) return;
  playStationChime();
  postToHost({ command: 'contextMenu', hash });
}

function onKeyDown(e: KeyboardEvent): void {
  if (!selectedHash || !filteredCommits.length) return;
  const idx = filteredCommits.findIndex(c => c.hash === selectedHash);
  if (idx === -1) return;

  if (e.key === 'ArrowDown' && idx < filteredCommits.length - 1) {
    const next = filteredCommits[idx + 1];
    selectedHash = next.hash;
    openInspector(next);
    scrollToRow(idx + 1);
    playStationChime();
    renderGraph();
    e.preventDefault();
  } else if (e.key === 'ArrowUp' && idx > 0) {
    const prev = filteredCommits[idx - 1];
    selectedHash = prev.hash;
    openInspector(prev);
    scrollToRow(idx - 1);
    playStationChime();
    renderGraph();
    e.preventDefault();
  } else if (e.key === 'Escape') {
    closeInspector();
    clearJourney();
  }
}

function scrollToRow(displayRow: number): void {
  const targetScrollTop = displayRow * ROW_HEIGHT - viewport.clientHeight / 2 + ROW_HEIGHT / 2;
  viewport.scrollTo({ top: Math.max(0, targetScrollTop), behavior: 'smooth' });
}

// ─── Responsive Inspector Drawer ─────────────────────────────────────────────

function openInspector(commit: VisualCommit): void {
  const isNarrow = viewport.clientWidth < 560;

  if (isNarrow) {
    inspectorDrawer.style.position = 'absolute';
    inspectorDrawer.style.top = '0';
    inspectorDrawer.style.right = '0';
    inspectorDrawer.style.bottom = '0';
    inspectorDrawer.style.width = '100%';
    inspectorDrawer.style.maxWidth = '340px';
    inspectorDrawer.style.minWidth = '0';
    inspectorDrawer.style.zIndex = '100';
    inspectorDrawer.style.boxShadow = '-4px 0 24px rgba(0,0,0,0.6)';
  } else {
    inspectorDrawer.style.position = 'relative';
    inspectorDrawer.style.top = '';
    inspectorDrawer.style.right = '';
    inspectorDrawer.style.bottom = '';
    inspectorDrawer.style.width = '320px';
    inspectorDrawer.style.minWidth = '320px';
    inspectorDrawer.style.maxWidth = '320px';
    inspectorDrawer.style.zIndex = '1';
    inspectorDrawer.style.boxShadow = 'none';
  }

  const branchBadges = commit.refs.map(ref => {
    let color = '#38BDF8';
    if (ref.startsWith('tag:')) color = '#F59E0B';
    else if (ref.startsWith('HEAD')) color = '#22C55E';
    else if (ref.startsWith('origin/')) color = '#EC4899';
    return `<span style="padding:2px 8px;background:${color}22;border:1px solid ${color}55;border-radius:4px;color:${color};font-size:11px;">${escapeHtml(ref)}</span>`;
  }).join(' ');

  inspectorContent.innerHTML = `
    <div style="margin-bottom:14px;">
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:8px;">
        <span style="width:12px;height:12px;border-radius:50%;background:${commit.color};display:inline-block;flex-shrink:0;"></span>
        <span style="font-family:monospace;font-size:13px;font-weight:600;">${escapeHtml(commit.shortHash)}</span>
        <span style="font-size:10px;padding:1px 5px;border-radius:3px;background:${stationTypeBadge(commit.stationType)[1]};color:${stationTypeBadge(commit.stationType)[0]};border:1px solid ${stationTypeBadge(commit.stationType)[0]}44;">${stationTypeBadge(commit.stationType)[2]}</span>
      </div>
      ${branchBadges ? `<div style="margin-bottom:8px;display:flex;flex-wrap:wrap;gap:4px;">${branchBadges}</div>` : ''}
      <div style="font-size:13px;font-weight:600;line-height:1.5;margin-bottom:10px;word-break:break-word;">${escapeHtml(commit.subject)}</div>
    </div>

    <div style="display:grid;grid-template-columns:75px 1fr;gap:4px 8px;font-size:11px;margin-bottom:14px;">
      <span style="color:#888;">Author</span><span>${escapeHtml(commit.authorName)}</span>
      <span style="color:#888;">Date</span><span>${escapeHtml(commit.relativeDate)}</span>
      <span style="color:#888;">Full SHA</span>
      <span style="font-family:monospace;font-size:10px;word-break:break-all;cursor:pointer;" title="Click to copy" id="sha-copy-target">${escapeHtml(commit.hash)}</span>
      ${commit.parentHashes.length ? `<span style="color:#888;">Parents</span><span style="font-family:monospace;font-size:10px;">${commit.parentHashes.map(p => escapeHtml(p.slice(0, 8))).join(' · ')}</span>` : ''}
    </div>

    <div style="display:flex;flex-direction:column;gap:6px;" id="inspector-actions">
      <button data-action="checkout" style="${actionBtnStyle('#38BDF8')}">⬡ Checkout</button>
      <button data-action="createBranch" style="${actionBtnStyle('#22C55E')}">⎇ Create Branch Here</button>
      ${commit.parentHashes.length ? `<button data-action="diff" style="${actionBtnStyle('#A855F7')}">⊟ Diff vs Parent</button>` : ''}
      <button data-action="resetSoft" style="${actionBtnStyle('#F59E0B')}">↩ Reset (Soft)</button>
      <button data-action="resetHard" style="${actionBtnStyle('#EC4899')}">⚠ Reset (Hard)</button>
      <button data-action="copySha" style="${actionBtnStyle('#06B6D4')}">⎘ Copy SHA</button>
      <button data-action="journeyFrom" style="${actionBtnStyle('#A855F7')}">🗺 Plan Journey From Here</button>
    </div>
  `;

  // Attach event listeners
  const shaSpan = inspectorContent.querySelector('#sha-copy-target') as HTMLElement | null;
  if (shaSpan) {
    shaSpan.addEventListener('click', () => {
      navigator.clipboard.writeText(commit.hash);
      shaSpan.style.color = '#22C55E';
      playStationChime();
      setTimeout(() => { shaSpan.style.color = ''; }, 1200);
    });
  }

  const actionsContainer = inspectorContent.querySelector('#inspector-actions');
  if (actionsContainer) {
    for (const btn of actionsContainer.querySelectorAll('button[data-action]')) {
      btn.addEventListener('click', () => {
        const action = (btn as HTMLElement).dataset['action'];
        if (action === 'checkout') {
          playDepartureChime();
          postToHost({ command: 'checkout', hash: commit.hash });
        } else if (action === 'createBranch') {
          playDepartureChime();
          postToHost({ command: 'createBranch', hash: commit.hash });
        } else if (action === 'diff') {
          if (commit.parentHashes.length > 0) {
            playDepartureChime();
            postToHost({ command: 'diff', hash: commit.hash, parentHash: commit.parentHashes[0] });
          }
        } else if (action === 'resetSoft') {
          playDepartureChime();
          postToHost({ command: 'resetSoft', hash: commit.hash });
        } else if (action === 'resetHard') {
          postToHost({ command: 'resetHard', hash: commit.hash });
        } else if (action === 'copySha') {
          navigator.clipboard.writeText(commit.hash);
          playStationChime();
          (btn as HTMLElement).textContent = '✓ Copied SHA!';
          setTimeout(() => { (btn as HTMLElement).textContent = '⎘ Copy SHA'; }, 1200);
        } else if (action === 'journeyFrom') {
          journeySource = commit.hash;
          journeyPanel.style.display = 'flex';
          journeyInfo.textContent = `🚉 From: ${commit.shortHash} — Alt+click a destination station`;
          playStationChime();
        }
      });
    }
  }
}

function stationTypeBadge(type: string): [string, string, string] {
  switch (type) {
    case 'merge': return ['#A855F7', '#A855F722', '⇝ merge'];
    case 'branch_tip': return ['#38BDF8', '#38BDF822', '⬡ tip'];
    case 'stash': return ['#F59E0B', '#F59E0B22', '◎ stash'];
    default: return ['#888', '#33333344', '● stop'];
  }
}

function actionBtnStyle(color: string): string {
  return `width:100%;padding:6px 10px;background:${color}18;border:1px solid ${color}44;border-radius:4px;color:${color};font-size:11px;cursor:pointer;text-align:left;`;
}

function closeInspector(): void {
  inspectorDrawer.style.width = '0';
  inspectorDrawer.style.minWidth = '0';
  inspectorDrawer.style.maxWidth = '0';
  inspectorDrawer.style.boxShadow = 'none';
  selectedHash = null;
  renderGraph();
}

// ─── Journey Planner ──────────────────────────────────────────────────────────

function computeJourney(): void {
  if (!journeySource || !journeyTarget) return;

  const src = allCommits.find(c => c.hash === journeySource);
  const dst = allCommits.find(c => c.hash === journeyTarget);
  if (!src || !dst) return;

  const commitByHash = new Map<string, VisualCommit>();
  for (const item of allCommits) {
    commitByHash.set(item.hash, item);
    commitByHash.set(item.shortHash, item);
  }

  const queue: string[] = [journeySource!];
  const prev = new Map<string, string | null>();
  prev.set(journeySource!, null);
  let found = false;

  bfs: while (queue.length > 0) {
    const cur = queue.shift()!;
    const commit = commitByHash.get(cur);
    if (!commit) continue;
    for (const ph of commit.parentHashes) {
      if (prev.has(ph)) continue;
      prev.set(ph, cur);
      if (ph === journeyTarget) { found = true; break bfs; }
      queue.push(ph);
    }
  }

  if (!found) {
    journeyHashes = new Set([journeySource!, journeyTarget!]);
    journeyInfo.textContent = `🗺 No direct track connection between ${src.shortHash} and ${dst.shortHash}`;
    const clearBtn = document.getElementById('clear-journey');
    if (clearBtn) clearBtn.style.display = 'inline-block';
    renderGraph();
    return;
  }

  // Reconstruct path
  const stops: string[] = [];
  let cur: string | null = journeyTarget!;
  while (cur) {
    stops.unshift(cur);
    cur = prev.get(cur) ?? null;
  }

  journeyHashes = new Set(stops);
  const interchanges = stops.filter(h => commitByHash.get(h)?.stationType === 'merge').length;
  journeyInfo.textContent = `🗺 Route: ${src.shortHash} → ${dst.shortHash} · ${stops.length} stops · ${interchanges} interchanges`;

  const clearBtn = document.getElementById('clear-journey');
  if (clearBtn) clearBtn.style.display = 'inline-block';

  playArrivalChime();
  renderGraph();
}

function clearJourney(): void {
  journeySource = null;
  journeyTarget = null;
  journeyHashes = new Set();
  journeyPanel.style.display = 'none';
  journeyInfo.textContent = '';
  const clearBtn = document.getElementById('clear-journey');
  if (clearBtn) clearBtn.style.display = 'none';
  renderGraph();
}

// ─── Utilities ────────────────────────────────────────────────────────────────

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  id: string,
  props: Record<string, string | boolean | undefined> = {}
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (id) element.id = id;
  for (const [k, v] of Object.entries(props)) {
    if (k === 'textContent') element.textContent = v as string;
    else if (k === 'type') (element as HTMLInputElement).type = v as string;
    else if (k === 'placeholder') (element as HTMLInputElement).placeholder = v as string;
    else if (k === 'title') element.title = v as string;
    else if (v !== undefined) element.setAttribute(k, v as string);
  }
  return element;
}

function append(parent: HTMLElement, ...children: HTMLElement[]): void {
  for (const c of children) parent.appendChild(c);
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ─── Bootstrap ────────────────────────────────────────────────────────────────

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}
