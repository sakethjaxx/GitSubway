import { DEFAULT_LAYOUT } from '../graph/curveGeometry';
import type { TransitGraphData } from '../graph/graphComposer';
import { state, escapeHtml, type EmptyStateType, type HostMessage } from './types';
import { playDepartureChime, playStationChime, toggleSound } from './audio';
import { applyFilter, renderGraph, onScroll, skeletonMarkup, rowCenter } from './renderer';
import {
  renderEmptyState, hideEmptyState, openInspector, closeInspector,
  computeJourney, clearJourney, setJourneyText, setupInspector, setInspectorVisible
} from './drawer';
import { icon } from './icons';
import { CSS } from './styles';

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
  if (state.isDemoMode) return;
  vscodeApi?.postMessage({ ...message, repo: state.selector.value });
}

function init(): void {
  state.bindRowEvents = bindRowEvents;
  state.postToHost = postToHost;
  state.syncControls = syncControls;
  buildDOM();
  setupInspector(vscodeApi?.getState(), sizes => vscodeApi?.setState(sizes));
  bindEvents();
  postToHost({ command: 'ready' });
}

// ─── DOM ──────────────────────────────────────────────────────────────────────

const REMOTE_ACTIONS = [
  { id: 'fetch', label: 'Fetch', title: 'Fetch from remote', glyph: 'fetch' },
  { id: 'pull', label: 'Pull', title: 'Pull from remote', glyph: 'pull' },
  { id: 'push', label: 'Push', title: 'Push to remote', glyph: 'push' }
] as const;

function buildDOM(): void {
  const style = document.createElement('style');
  style.id = 'gs-styles';
  style.textContent = CSS;
  document.head.appendChild(style);

  const remote = REMOTE_ACTIONS.map(a =>
    `<button class="gs-btn gs-btn--act" data-remote="${a.id}" title="${a.title}" aria-label="${a.title}">` +
    `<span class="gs-btn-ico">${icon(a.glyph)}</span><span class="gs-btn-label">${a.label}</span></button>`
  ).join('');

  const root = document.createElement('div');
  root.className = 'gs-root';
  root.innerHTML = `
    <header class="gs-header">
      <select id="repos" class="gs-select" title="Repository" aria-label="Repository" hidden></select>
      <span class="gs-branch">${icon('branch')}<span id="hud-branch" class="gs-branch-name">Loading…</span></span>
      <span id="hud-status" class="gs-meta"></span>
      <span id="demo-tag" class="gs-tag" hidden>Sample data</span>
      <button id="exit-demo-btn" class="gs-btn gs-btn--outline" hidden>Exit sample</button>
      <span class="gs-spacer"></span>
      <div class="gs-group">${remote}</div>
      <span class="gs-sep"></span>
      <div class="gs-group">
        <button id="sound-btn" class="gs-btn gs-btn--icon" title="Mute chimes" aria-label="Mute chimes">${icon('volumeOn')}</button>
        <button id="toggle-details" class="gs-btn gs-btn--icon" aria-controls="inspector-drawer" hidden>${icon('panel')}</button>
        <button id="refresh-btn" class="gs-btn gs-btn--icon" title="Refresh history" aria-label="Refresh history">${icon('refresh')}</button>
      </div>
    </header>

    <div class="gs-filterbar">
      <div class="gs-field">
        ${icon('search')}
        <input id="search-input" class="gs-input" type="text" spellcheck="false" autocomplete="off"
          placeholder="Filter by message, author, SHA or ref" aria-label="Filter commits">
        <button id="clear-search" class="gs-btn gs-btn--sm" title="Clear filter" aria-label="Clear filter" hidden>${icon('x')}</button>
      </div>
      <button id="express-toggle" class="gs-btn gs-btn--outline gs-btn--act" aria-pressed="false"
        title="Show only merges, branch tips and stashes">
        <span class="gs-btn-ico">${icon('filter')}</span><span class="gs-btn-label">Milestones</span>
      </button>
      <span id="count" class="gs-meta" aria-live="polite"></span>
    </div>

    <div id="warning-banner" class="gs-banner gs-banner--warn" role="status" hidden></div>
    <div id="journey-panel" class="gs-banner" role="status" hidden>
      ${icon('route')}
      <span id="journey-info" class="gs-banner-text"></span>
      <button id="clear-journey" class="gs-btn">Clear route</button>
    </div>

    <div class="gs-main">
      <div id="viewport" class="gs-viewport" aria-busy="false">
        <div id="scroll-spacer" style="position:absolute;top:0;left:0;width:1px"></div>
        <svg id="svg-tracks" style="position:absolute;top:0;left:0;pointer-events:none" aria-hidden="true"></svg>
        <div id="station-layer" style="position:absolute;top:0;left:0"></div>
        <div id="meta-list" role="listbox" aria-label="Commit history" style="position:absolute;top:0"></div>
        <button id="load-more" class="gs-btn gs-btn--outline" style="position:absolute;left:12px" hidden>Load more commits</button>
        <div id="empty-state-container" class="gs-empty" hidden></div>
      </div>
      <aside id="inspector-drawer" class="gs-drawer" aria-label="Commit details" hidden>
        <div id="drawer-resize" class="gs-resize" role="separator" tabindex="0" aria-label="Resize commit details" aria-controls="inspector-content"></div>
        <div class="gs-drawer-inner">
          <div class="gs-drawer-head">
            <span class="gs-drawer-title">Commit details</span>
            <span class="gs-spacer"></span>
            <button id="collapse-details" class="gs-btn gs-btn--sm" title="Collapse details" aria-label="Collapse commit details">${icon('collapse')}</button>
            <button id="close-inspector" class="gs-btn gs-btn--sm" title="Close" aria-label="Close commit details">${icon('x')}</button>
          </div>
          <div id="inspector-content" class="gs-drawer-body"></div>
        </div>
      </aside>
    </div>`;

  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>('#' + id)!;
  state.selector = $<HTMLSelectElement>('repos');
  state.hudBranch = $('hud-branch');
  state.hudStatus = $('hud-status');
  state.demoTag = $('demo-tag');
  state.exitDemoBtn = $('exit-demo-btn');
  state.soundBtn = $('sound-btn');
  state.searchInput = $<HTMLInputElement>('search-input');
  state.clearFilterBtn = $<HTMLButtonElement>('clear-search');
  state.expressBtn = $<HTMLButtonElement>('express-toggle');
  state.countEl = $('count');
  state.warningBanner = $('warning-banner');
  state.journeyPanel = $('journey-panel');
  state.journeyInfo = $('journey-info');
  state.viewport = $('viewport');
  state.scrollSpacer = $('scroll-spacer');
  state.svgTrackLayer = root.querySelector('#svg-tracks') as unknown as SVGSVGElement;
  state.stationLayer = $('station-layer');
  state.metaList = $('meta-list');
  state.moreButton = $<HTMLButtonElement>('load-more');
  state.emptyStateContainer = $('empty-state-container');
  state.inspectorDrawer = $('inspector-drawer');
  state.inspectorContent = $('inspector-content');
  state.actionButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-remote]'));

  // Header
  state.selector.onchange = () => postToHost({ command: 'selectRepo', path: state.selector.value });
  state.exitDemoBtn.addEventListener('click', exitDemo);
  $('refresh-btn').addEventListener('click', () => {
    if (state.isDemoMode) exitDemo();
    else postToHost({ command: 'refresh' });
  });

  state.soundBtn.addEventListener('click', () => {
    const on = toggleSound();
    state.soundBtn.innerHTML = icon(on ? 'volumeOn' : 'volumeOff');
    const label = on ? 'Mute chimes' : 'Unmute chimes';
    state.soundBtn.title = label;
    state.soundBtn.setAttribute('aria-label', label);
    if (on) playStationChime();
  });
  for (const btn of state.actionButtons) {
    btn.addEventListener('click', () => {
      if (state.isDemoMode || !state.selector.value) return;
      btn.classList.add('is-loading');
      setTimeout(() => btn.classList.remove('is-loading'), 15000);
      postToHost({ command: btn.dataset['remote'] });
    });
  }

  // Filter bar
  state.searchInput.addEventListener('input', onSearch);
  state.clearFilterBtn.addEventListener('click', () => {
    state.searchInput.value = '';
    state.searchInput.dispatchEvent(new Event('input'));
    state.searchInput.focus();
  });
  state.expressBtn.addEventListener('click', () => {
    state.viewport.scrollTop = 0;
    state.showExpressOnly = !state.showExpressOnly;
    state.expressBtn.setAttribute('aria-pressed', String(state.showExpressOnly));
    applyFilter();
    renderGraph();
  });
  $('clear-journey').addEventListener('click', clearJourney);

  // Viewport
  state.viewport.addEventListener('scroll', onScroll, { passive: true });
  state.metaList.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('[data-action="clear-filter"]')) {
      state.searchQuery = state.searchInput.value = '';
      state.clearFilterBtn.hidden = true;
      state.showExpressOnly = false;
      state.expressBtn.setAttribute('aria-pressed', 'false');
      applyFilter();
      renderGraph();
    }
  });
  state.moreButton.addEventListener('click', () => {
    state.moreButton.classList.add('is-loading');
    state.moreButton.disabled = true;
    postToHost({ command: 'loadMore' });
  });
  $('close-inspector').addEventListener('click', closeInspector);

  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = '';
    app.appendChild(root);
  } else {
    document.body.appendChild(root);
  }
}

/** Enables or disables controls that need a live repository. */
function syncControls(): void {
  const off = state.isDemoMode || state.currentEmptyState !== null;
  for (const btn of state.actionButtons) btn.disabled = off;
}

function exitDemo(): void {
  state.isDemoMode = false;
  state.demoTag.hidden = true;
  state.exitDemoBtn.hidden = true;
  syncControls();
  postToHost({ command: 'refresh' });
}

function bindEvents(): void {
  window.addEventListener('message', onMessage);
  document.addEventListener('keydown', onKeyDown);
  new ResizeObserver(() => {
    if (state.graphData && !state.currentEmptyState) renderGraph();
  }).observe(state.viewport);
  window.addEventListener('error', (e) => {
    postToHost({ command: 'error', message: e.message, filename: e.filename, lineno: e.lineno });
  });
}

// ─── Message handling ─────────────────────────────────────────────────────────

function onMessage(event: MessageEvent): void {
  const msg: HostMessage = event.data;
  if (!msg || typeof msg !== 'object') return;

  switch (msg.command) {
    case 'loadGraph': {
      if (state.isDemoMode) return;
      state.hasMore = !!msg.hasMore;
      state.moreButton.disabled = false;
      state.moreButton.classList.remove('is-loading');
      state.moreButton.hidden = !state.hasMore;
      state.viewport.setAttribute('aria-busy', 'false');
      for (const btn of state.actionButtons) btn.classList.remove('is-loading');
      if (state.selector.value !== (msg.activeRepoPath ?? '')) {
        state.viewport.scrollTop = 0;
        state.searchInput.value = state.searchQuery = '';
        state.clearFilterBtn.hidden = true;
      }
      state.selectedHash = null;
      setInspectorVisible(false);
      state.journeyPanel.hidden = true;
      state.selector.replaceChildren(...(msg.repos ?? []).map((path: string) => {
        const option = new Option(path.split(/[\\/]/).filter(Boolean).pop() ?? path, path);
        option.title = path;
        return option;
      }));
      state.selector.value = msg.activeRepoPath ?? '';
      state.selector.hidden = state.selector.length < 2;
      state.layout = msg.layout ?? DEFAULT_LAYOUT;
      loadGraph(
        msg.data as TransitGraphData,
        msg.isDegraded as boolean,
        msg.warning as string | undefined,
        msg.headBranch as string | undefined,
        msg.aheadBehind as string | undefined,
        msg.emptyState as EmptyStateType | undefined
      );
      break;
    }
    case 'updateHUD':
      updateHUD(msg.headBranch as string, msg.aheadBehind as string);
      break;
    case 'loading':
      if (state.isDemoMode) return;
      showLoadingState();
      break;
    case 'startJourney':
      if (typeof msg.hash === 'string') {
        state.journeySource = msg.hash;
        state.journeyPanel.hidden = false;
        setJourneyText(`Route start <span class="gs-mono">${escapeHtml(msg.hash.slice(0, 7))}</span>. Alt-click another commit to set the destination.`);
      }
      break;
  }
}

function setWarning(message?: string): void {
  state.warningBanner.hidden = !message;
  state.warningBanner.innerHTML = message
    ? `${icon('alert')}<span class="gs-banner-text">${escapeHtml(message)}</span>`
    : '';
}

function loadGraph(
  data: TransitGraphData,
  _degraded: boolean,
  warning?: string,
  headBranch?: string,
  aheadBehind?: string,
  emptyState?: EmptyStateType
): void {
  if (state.isDemoMode) return;

  state.currentEmptyState = emptyState ?? (data.commits.length === 0 ? 'no-repo' : null);
  state.graphData = data;
  state.allCommits = data.commits;
  state.selectedHash = null;
  state.journeySource = null;
  state.journeyTarget = null;
  state.journeyHashes = new Set();
  syncControls();

  if (headBranch) {
    updateHUD(headBranch, aheadBehind ?? '');
  } else if (state.currentEmptyState) {
    state.hudBranch.textContent = 'No repository';
    state.hudStatus.textContent = '';
  }

  setWarning(warning && !state.currentEmptyState ? warning : undefined);

  if (state.currentEmptyState) {
    state.countEl.hidden = true;
    renderEmptyState(state.currentEmptyState, warning);
    return;
  }

  hideEmptyState();
  applyFilter();
  renderGraph();
}

/** "↑2 ↓1" from the host becomes "2 ahead · 1 behind". */
function formatSync(raw: string): string {
  const ahead = /↑(\d+)/.exec(raw)?.[1];
  const behind = /↓(\d+)/.exec(raw)?.[1];
  const parts: string[] = [];
  if (ahead) parts.push(`${ahead} ahead`);
  if (behind) parts.push(`${behind} behind`);
  return parts.length ? parts.join(' · ') : raw;
}

function updateHUD(branch: string, aheadBehind: string): void {
  state.hudBranch.textContent = branch;
  state.hudStatus.textContent = formatSync(aheadBehind);
}

function showLoadingState(): void {
  hideEmptyState();
  state.viewport.setAttribute('aria-busy', 'true');
  state.metaList.style.left = '0';
  state.metaList.style.width = '100%';
  state.metaList.innerHTML = skeletonMarkup();
  state.svgTrackLayer.innerHTML = '';
  state.stationLayer.innerHTML = '';
  state.countEl.hidden = false;
  state.countEl.textContent = 'Loading…';
}

function onSearch(e: Event): void {
  state.viewport.scrollTop = 0;
  state.searchQuery = (e.target as HTMLInputElement).value;
  state.clearFilterBtn.hidden = state.searchQuery.length === 0;
  applyFilter();
  renderGraph();
}

// ─── Commit interaction ───────────────────────────────────────────────────────

function bindRowEvents(): void {
  for (const item of state.stationLayer.querySelectorAll('svg[data-hash]')) {
    item.addEventListener('click', onCommitClick);
    item.addEventListener('contextmenu', onCommitContextMenu);
  }
  for (const item of state.metaList.querySelectorAll('.gs-row')) {
    item.addEventListener('click', onCommitClick);
    item.addEventListener('dblclick', onCommitDblClick);
    item.addEventListener('contextmenu', onCommitContextMenu);
    item.addEventListener('keydown', (e) => {
      const key = (e as KeyboardEvent).key;
      if (key === 'Enter' || key === ' ') {
        e.preventDefault();
        onCommitClick(e);
        focusSelected();
      }
    });
  }
}

function focusSelected(): void {
  if (!state.selectedHash) return;
  state.metaList.querySelector<HTMLElement>(`[data-hash="${state.selectedHash}"]`)?.focus({ preventScroll: true });
}

function onCommitClick(e: Event): void {
  e.stopPropagation();
  const hash = (e.currentTarget as HTMLElement).dataset['hash'];
  if (!hash) return;

  const commit = state.allCommits.find(c => c.hash === hash);
  if (!commit) return;

  if (hash === 'WORKING_TREE') {
    postToHost({ command: 'diff', hash });
    return;
  }

  // Route planning with Alt
  if ((e as MouseEvent).altKey) {
    if (!state.journeySource) {
      state.journeySource = hash;
      state.journeyPanel.hidden = false;
      setJourneyText(`Route start <span class="gs-mono">${escapeHtml(commit.shortHash)}</span>. Alt-click another commit to set the destination.`);
      playStationChime();
    } else if (!state.journeyTarget) {
      state.journeyTarget = hash;
      computeJourney();
    }
    return;
  }

  playStationChime();
  state.selectedHash = hash;
  openInspector(commit);
  renderGraph();
  state.metaList.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
}

function onCommitDblClick(e: Event): void {
  e.stopPropagation();
  const hash = (e.currentTarget as HTMLElement).dataset['hash'];
  if (!hash) return;
  const commit = state.allCommits.find(c => c.hash === hash);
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
  if (e.key === 'Escape') {
    closeInspector();
    clearJourney();
    return;
  }
  if (!state.selectedHash || !state.filteredCommits.length) return;
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  const idx = state.filteredCommits.findIndex(c => c.hash === state.selectedHash);
  if (idx === -1) return;

  const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
  const next = state.filteredCommits[idx + step];
  if (!step || !next) return;

  state.selectedHash = next.hash;
  openInspector(next);
  renderGraph();
  scrollToRow(idx + step);
  playStationChime();
  focusSelected();
  e.preventDefault();
}

function scrollToRow(displayRow: number): void {
  const targetScrollTop = rowCenter(displayRow) - state.viewport.clientHeight / 2;
  state.viewport.scrollTo({ top: Math.max(0, targetScrollTop), behavior: 'smooth' });
}

// ─── Bootstrap ────────────────────────────────────────────────────────────────

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}
