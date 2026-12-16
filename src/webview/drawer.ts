import { findJourneyPath, buildTransitGraph, type TransitGraphData } from '../graph/graphComposer';
import type { VisualCommit } from '../graph/graphTypes';
import type { RawCommit } from '../git/gitTypes';
import { state, escapeHtml, type EmptyStateType } from './types';
import { playDepartureChime, playStationChime, playArrivalChime } from './audio';
import { applyFilter, renderGraph, refBadges } from './renderer';
import { icon } from './icons';

// ─── Empty states ─────────────────────────────────────────────────────────────

interface EmptyCopy {
  title: string;
  body: string;
  primary: 'init' | 'retry';
}

function emptyCopy(type: EmptyStateType, warningMsg?: string): EmptyCopy {
  if (type === 'error') {
    return { title: 'Couldn’t load history', body: warningMsg ?? 'GitSubway failed to read this repository.', primary: 'retry' };
  }
  if (type === 'empty-repo') {
    return {
      title: 'No commits yet',
      body: 'This repository has no history. Make your first commit and it will appear here.',
      primary: 'retry'
    };
  }
  return {
    title: 'No repository found',
    body: warningMsg || 'This folder isn’t a Git repository. Initialize one to start tracking history, or browse sample data.',
    primary: 'init'
  };
}

export function renderEmptyState(type: EmptyStateType, warningMsg?: string): void {
  state.emptyStateContainer.hidden = false;
  state.svgTrackLayer.innerHTML = '';
  state.stationLayer.innerHTML = '';
  state.metaList.innerHTML = '';
  state.viewport.scrollTop = 0;
  state.svgTrackLayer.style.height = '0';
  state.scrollSpacer.style.height = '0';
  state.moreButton.hidden = true;

  const copy = emptyCopy(type, warningMsg);
  const primary = copy.primary === 'init'
    ? `<button class="gs-btn gs-btn--primary" data-action="init">${icon('plus')}Initialize repository</button>`
    : `<button class="gs-btn gs-btn--primary" data-action="retry">${icon('refresh')}Retry</button>`;
  const retry = copy.primary === 'init'
    ? `<button class="gs-btn" data-action="retry">${icon('refresh')}Retry detection</button>`
    : '';

  state.emptyStateContainer.innerHTML = `
    <div class="gs-empty-icon">${icon('gitGraph', 20)}</div>
    <h2>${escapeHtml(copy.title)}</h2>
    <p>${escapeHtml(copy.body)}</p>
    <div class="gs-empty-actions">
      ${primary}
      <button class="gs-btn gs-btn--outline" data-action="demo">${icon('branch')}View sample history</button>
      ${retry}
    </div>`;

  const on = (action: string, fn: () => void) =>
    state.emptyStateContainer.querySelector(`[data-action="${action}"]`)?.addEventListener('click', fn);
  on('init', () => { state.postToHost({ command: 'initRepo' }); playDepartureChime(); });
  on('demo', () => { loadDemoDataset(); playDepartureChime(); });
  on('retry', () => state.postToHost({ command: 'refresh' }));
}

export function hideEmptyState(): void {
  state.emptyStateContainer.hidden = true;
}

// ─── Sample data ──────────────────────────────────────────────────────────────

function loadDemoDataset(): void {
  state.isDemoMode = true;
  state.currentEmptyState = null;
  hideEmptyState();
  state.demoTag.hidden = false;
  state.exitDemoBtn.hidden = false;
  state.warningBanner.hidden = true;
  state.syncControls();

  const demoData = generateDemoTransitData();
  state.graphData = demoData;
  state.allCommits = demoData.commits;
  state.selectedHash = null;
  state.journeySource = null;
  state.journeyTarget = null;
  state.journeyHashes = new Set();

  state.hudBranch.textContent = 'main';
  state.hudStatus.textContent = '';

  applyFilter();
  renderGraph();
}

/** A believable product-team history: two feature branches, a hotfix and two releases. */
function generateDemoTransitData(): TransitGraphData {
  const pad = (s: string) => (s + 'a3c5e7f9b1d2468ace02468bdf13579ace02468b').slice(0, 40);
  const mk = (short: string, parents: string[], authorName: string, relativeDate: string, refs: string[], subject: string): RawCommit =>
    ({ hash: pad(short), shortHash: short, parentHashes: parents.map(pad), authorName, relativeDate, refs, subject });

  const c: RawCommit[] = [
    mk('f01a8b9', ['e90b8a7', 'd87c6b5'], 'Maya Patel', '1 hour ago', ['HEAD -> main', 'origin/main', 'tag: v2.4.0'], 'Release 2.4.0'),
    mk('e90b8a7', ['c76b5a4'], 'Maya Patel', '4 hours ago', [], 'docs: document rate limits for the public API'),
    mk('d87c6b5', ['b65a4f3'], 'Tomás Herrera', '6 hours ago', ['hotfix/invoice-rounding'], 'fix(billing): round invoice totals half-even to match Stripe'),
    mk('c76b5a4', ['a54f3e2', '943e2d1'], 'Maya Patel', '10 hours ago', [], 'Merge branch \'feature/saved-filters\''),
    mk('943e2d1', ['832d1c0'], 'Priya Raman', '14 hours ago', ['feature/saved-filters'], 'feat(search): persist saved filters per workspace'),
    mk('b65a4f3', ['a54f3e2'], 'Tomás Herrera', '16 hours ago', [], 'test(billing): cover proration across plan changes'),
    mk('832d1c0', ['721c0b9'], 'Priya Raman', '18 hours ago', [], 'refactor(search): extract query parser into its own module'),
    mk('a54f3e2', ['610b9a8', '509a8f7'], 'Maya Patel', '20 hours ago', ['tag: v2.3.0'], 'Merge branch \'feature/sso\''),
    mk('721c0b9', ['610b9a8'], 'Priya Raman', '1 day ago', [], 'feat(search): add facet counts to result headers'),
    mk('509a8f7', ['4f8a8f7'], 'Daniel Okafor', '1 day ago', ['feature/sso'], 'feat(auth): SAML single sign-on for enterprise orgs'),
    mk('610b9a8', ['3e7a8f7'], 'Lena Vogel', '2 days ago', [], 'perf(db): add composite index on events(org_id, created_at)'),
    mk('4f8a8f7', ['3e7a8f7'], 'Daniel Okafor', '2 days ago', [], 'feat(auth): add OIDC discovery and metadata caching'),
    mk('3e7a8f7', ['2d6a8f7'], 'Lena Vogel', '3 days ago', [], 'chore(deps): bump postgres driver to 8.13'),
    mk('2d6a8f7', [], 'Maya Patel', '4 days ago', [], 'chore: initial project scaffold')
  ];

  return buildTransitGraph(c, state.layout);
}

// ─── Inspector ────────────────────────────────────────────────────────────────

export function inspectorBounds(width: number, height: number) {
  const bottom = width < 760;
  const max = Math.floor(bottom ? height * 0.65 : Math.min(width - 420, width * 0.55));
  return { bottom, min: Math.min(max, bottom ? 140 : 280), max };
}

export function setupInspector(saved: unknown, persist: (sizes: object) => void) {
  const drawer = state.inspectorDrawer;
  const main = drawer.parentElement!;
  const handle = document.getElementById('drawer-resize')!;
  const toggle = document.getElementById('toggle-details')!;
  const sizes = { width: 320, height: 260 };
  if (saved && typeof saved === 'object') {
    if ('width' in saved && typeof saved.width === 'number') sizes.width = saved.width;
    if ('height' in saved && typeof saved.height === 'number') sizes.height = saved.height;
  }

  function layout(request?: number) {
    const { bottom, min, max } = inspectorBounds(main.clientWidth, main.clientHeight);
    const axis = bottom ? 'height' : 'width';
    const size = Math.round(Math.max(min, Math.min(max, request ?? sizes[axis])));
    if (request !== undefined) sizes[axis] = size;
    main.classList.toggle('gs-bottom', bottom);
    drawer.style.flexBasis = size + 'px';
    handle.setAttribute('aria-orientation', bottom ? 'horizontal' : 'vertical');
    handle.setAttribute('aria-valuemin', String(min));
    handle.setAttribute('aria-valuemax', String(max));
    handle.setAttribute('aria-valuenow', String(size));
  }

  layout();
  new ResizeObserver(() => layout()).observe(main);
  handle.onpointerdown = e => {
    if (e.button !== 0) return;
    handle.setPointerCapture(e.pointerId);
  };
  handle.onpointermove = e => {
    if (!handle.hasPointerCapture(e.pointerId)) return;
    const rect = main.getBoundingClientRect();
    layout(main.classList.contains('gs-bottom') ? rect.bottom - e.clientY : rect.right - e.clientX);
  };
  handle.onlostpointercapture = () => persist(sizes);
  handle.onkeydown = e => {
    const [grow, shrink] = main.classList.contains('gs-bottom')
      ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    if (e.key !== grow && e.key !== shrink) return;
    e.preventDefault();
    e.stopPropagation();
    layout(Number(handle.getAttribute('aria-valuenow')) + (e.key === grow ? 16 : -16));
    persist(sizes);
  };
  toggle.onclick = () => {
    setInspectorVisible(drawer.hidden);
    if (!drawer.hidden) state.metaList.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
  };
  document.getElementById('collapse-details')!.onclick = () => {
    setInspectorVisible(false);
    toggle.focus();
  };
}

export function setInspectorVisible(visible: boolean) {
  state.inspectorDrawer.hidden = !visible;
  const toggle = document.getElementById('toggle-details')!;
  toggle.hidden = !state.selectedHash;
  toggle.title = visible ? 'Collapse commit details' : 'Show commit details';
  toggle.setAttribute('aria-label', toggle.title);
  toggle.setAttribute('aria-expanded', String(visible));
}

export function openInspector(commit: VisualCommit): void {
  setInspectorVisible(true);
  state.inspectorContent.scrollTop = 0;

  const isWorkingTree = commit.hash === 'WORKING_TREE';
  const hasParent = commit.parentHashes.length > 0;
  const refs = commit.refs.length ? `<div class="gs-refs">${refBadges(commit.refs)}</div>` : '';
  const parents = hasParent
    ? `<dt>Parents</dt><dd class="gs-mono">${commit.parentHashes.map(p => escapeHtml(p.slice(0, 7))).join(', ')}</dd>`
    : '';

  if (isWorkingTree) {
    state.inspectorContent.innerHTML = `
      <div>
        <h3 class="gs-d-subject">${escapeHtml(commit.subject)}</h3>
      </div>
      <dl class="gs-kv">
        <dt>Status</dt><dd>${escapeHtml(commit.authorName)}</dd>
        <dt>State</dt><dd class="gs-mono">${escapeHtml(commit.relativeDate)}</dd>
        ${parents}
      </dl>
      <hr class="gs-hr">
      <div>
        <p class="gs-label">Actions</p>
        <button class="gs-btn gs-btn--primary gs-btn--lg gs-btn--block" data-action="workingDiff">${icon('compare')}View working tree changes</button>
      </div>`;
    state.inspectorContent.querySelector('[data-action="workingDiff"]')?.addEventListener('click', () => {
      playDepartureChime();
      state.postToHost({ command: 'diff', hash: 'WORKING_TREE' });
    });
    return;
  }

  state.inspectorContent.innerHTML = `
    <div>
      <h3 class="gs-d-subject">${escapeHtml(commit.subject)}</h3>
      ${refs ? `<div style="margin-top:8px">${refs}</div>` : ''}
    </div>

    <dl class="gs-kv">
      <dt>Author</dt><dd>${escapeHtml(commit.authorName)}</dd>
      <dt>Date</dt><dd class="gs-mono">${escapeHtml(commit.relativeDate)}</dd>
      <dt>Commit</dt>
      <dd class="gs-sha">
        <code>${escapeHtml(commit.hash)}</code>
        <button class="gs-btn gs-btn--sm" data-action="copySha" title="Copy full SHA" aria-label="Copy full SHA">${icon('copy')}</button>
      </dd>
      ${parents}
    </dl>

    <hr class="gs-hr">

    <div>
      <p class="gs-label">Actions</p>
      <div class="gs-actions">
        <button class="gs-btn gs-btn--primary gs-btn--lg gs-btn--block gs-span-2" data-action="checkout">${icon('commit')}Check out commit</button>
        <button class="gs-btn gs-btn--outline gs-btn--lg" data-action="createBranch">${icon('branch')}New branch</button>
        <button class="gs-btn gs-btn--outline gs-btn--lg" data-action="diff" ${hasParent ? '' : 'disabled'}>${icon('compare')}View diff</button>
      </div>
    </div>

    <div class="gs-list">
      <button class="gs-btn gs-btn--block" data-action="journeyFrom">${icon('route')}Plan route from here</button>
    </div>

    <hr class="gs-hr">

    <div>
      <p class="gs-label">Reset current branch to this commit</p>
      <div class="gs-actions">
        <button class="gs-btn gs-btn--outline" data-action="resetSoft">${icon('undo')}Soft reset</button>
        <button class="gs-btn gs-btn--outline gs-btn--danger" data-action="resetHard">${icon('reset')}Hard reset</button>
      </div>
    </div>`;

  const post = (message: Record<string, unknown>, chime: () => void = playDepartureChime) => {
    chime();
    state.postToHost(message);
  };

  for (const btn of state.inspectorContent.querySelectorAll<HTMLButtonElement>('button[data-action]')) {
    btn.addEventListener('click', () => {
      switch (btn.dataset['action']) {
        case 'checkout': post({ command: 'checkout', hash: commit.hash }); break;
        case 'createBranch': post({ command: 'createBranch', hash: commit.hash }); break;
        case 'diff': if (hasParent) post({ command: 'diff', hash: commit.hash, parentHash: commit.parentHashes[0] }); break;
        case 'resetSoft': post({ command: 'resetSoft', hash: commit.hash }); break;
        case 'resetHard': state.postToHost({ command: 'resetHard', hash: commit.hash }); break;
        case 'copySha': {
          void navigator.clipboard.writeText(commit.hash);
          playStationChime();
          btn.innerHTML = icon('check');
          setTimeout(() => { btn.innerHTML = icon('copy'); }, 1200);
          break;
        }
        case 'journeyFrom':
          state.journeySource = commit.hash;
          state.journeyPanel.hidden = false;
          setJourneyText(`Route start <span class="gs-mono">${escapeHtml(commit.shortHash)}</span>. Alt-click another commit to set the destination.`);
          playStationChime();
          break;
      }
    });
  }
}

export function closeInspector(): void {
  state.selectedHash = null;
  setInspectorVisible(false);
  renderGraph();
}

// ─── Route planner ────────────────────────────────────────────────────────────

/** Sets the banner text (callers pass pre-escaped HTML). */
export function setJourneyText(html: string): void {
  state.journeyInfo.innerHTML = html;
}

export function computeJourney(): void {
  if (!state.journeySource || !state.journeyTarget) return;

  const src = state.allCommits.find(c => c.hash === state.journeySource);
  const dst = state.allCommits.find(c => c.hash === state.journeyTarget);
  if (!src || !dst) return;

  const from = `<span class="gs-mono">${escapeHtml(src.shortHash)}</span>`;
  const to = `<span class="gs-mono">${escapeHtml(dst.shortHash)}</span>`;
  const route = findJourneyPath(state.allCommits, src.hash, dst.hash);

  if (!route) {
    state.journeyHashes = new Set([state.journeySource, state.journeyTarget]);
    setJourneyText(`No path from ${from} to ${to}. Routes follow parent links from newer to older commits.`);
    renderGraph();
    return;
  }

  const stops = route.stops.map(c => c.hash);
  state.journeyHashes = new Set(stops);
  const n = route.interchanges.length;
  setJourneyText(
    `${from} ${icon('arrowRight')} ${to} · <span class="gs-mono">${stops.length}</span> commits · ` +
    `<span class="gs-mono">${n}</span> ${n === 1 ? 'branch change' : 'branch changes'}`
  );

  playArrivalChime();
  renderGraph();
}

export function clearJourney(): void {
  state.journeySource = null;
  state.journeyTarget = null;
  state.journeyHashes = new Set();
  state.journeyPanel.hidden = true;
  setJourneyText('');
  renderGraph();
}
