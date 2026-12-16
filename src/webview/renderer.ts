import { STATION_R, TRACK_WEIGHT, computeTrackPath, computeStashLoopPath, laneToX } from '../graph/curveGeometry';
import type { VisualCommit } from '../graph/graphTypes';
import { state, escapeHtml } from './types';
import { RowOffsets, VirtualScroller } from './scroller';

const scroller = new VirtualScroller();
let rows = new RowOffsets(0, state.layout.rowHeight);
let previous: VisualCommit[] | undefined;
let previousWidth = 0;
let layout = state.layout;

export function applyFilter() {
  state.filteredCommits = filterCommits(state.allCommits, state.searchQuery, state.showExpressOnly);
}

export function filterCommits(commits: VisualCommit[], query: string, express = false) {
  const q = query.toLowerCase().trim();

  return commits.filter(c => {
    if (express && c.stationType === 'normal') return false;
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

/** Updates the "N commits" counter in the filter bar. */
export function updateCount(): void {
  if (!state.countEl) return;
  const shown = state.filteredCommits.length;
  const total = state.allCommits.length;
  state.countEl.textContent = shown === total ? `${total} commits` : `${shown} of ${total} commits`;
  state.countEl.hidden = total === 0;
}

/** Placeholder rows shown while history is loading. */
export function skeletonMarkup(rows = 8): string {
  const widths = [72, 58, 81, 64, 76, 52, 69, 60];
  return Array.from({ length: rows }, (_, i) =>
    `<div class="gs-skel"><i style="width:${widths[i % widths.length]}%"></i><i style="width:${Math.round(widths[(i + 3) % widths.length]! / 2)}%"></i></div>`
  ).join('');
}

export function renderGraph(): void {
  if (state.currentEmptyState) return;
  updateCount();
  state.moreButton.hidden = !state.hasMore || !state.filteredCommits.length;
  if (!state.graphData) return;

  const commits = state.filteredCommits;
  if (commits.length === 0) {
    const q = state.searchQuery.trim();
    state.metaList.style.left = '0';
    state.metaList.style.width = '100%';
    state.metaList.innerHTML =
      `<div class="gs-nomatch"><strong>No matching commits</strong>` +
      (q ? `Nothing matches “${escapeHtml(q)}”.` : 'No milestone commits in this range.') +
      `<br><button class="gs-btn gs-btn--outline" data-action="clear-filter">Clear filters</button></div>`;
    state.svgTrackLayer.style.height = '0';
    state.svgTrackLayer.innerHTML = '';
    state.stationLayer.innerHTML = '';
    state.scrollSpacer.style.height = '0';
    return;
  }

  const width = state.viewport.clientWidth;
  if (!width) return;
  const anchor = rows.at(state.viewport.scrollTop);
  const offset = state.viewport.scrollTop - rows.top(anchor);
  if (previous !== commits || width !== previousWidth) {
    rows = new RowOffsets(commits.length, state.layout.rowHeight);
    if (previous !== commits) indexTracks(commits);
    previous = commits;
    previousWidth = width;
    const lanes = Math.max(1, (state.graphData.svgWidth - 2 * STATION_R) / state.layout.laneWidth);
    layout = { ...state.layout, laneWidth: Math.min(state.layout.laneWidth, width * 0.35 / lanes) };
    const svgWidth = Math.ceil(lanes * layout.laneWidth) + 2 * STATION_R;
    state.svgTrackLayer.style.width = svgWidth + 'px';
    state.svgTrackLayer.style.left = state.stationLayer.style.left = '12px';
    state.metaList.style.left = svgWidth + 12 + 'px';
    state.metaList.style.width = 'auto';
    state.metaList.style.right = '6px';
  }
  renderVirtualRows(commits, Math.min(anchor, commits.length - 1), offset);
}

// Keep long tracks that cross the window even when neither endpoint is mounted.
type Edge = { from: number; to: number; track: VisualCommit['tracks'][number] };
const buckets = new Map<number, Edge[]>();
const block = 64;

export function indexTracks(commits: VisualCommit[]) {
  buckets.clear();
  const indices = new Map(commits.map((c, i) => [c.hash, i]));
  commits.forEach((commit, from) => {
    for (const track of commit.tracks) {
      const to = indices.get(track.parentHash);
      if (to === undefined) continue;
      const edge = { from, to, track };
      for (let b = Math.floor(from / block); b <= Math.floor(to / block); b++) {
        if (!buckets.has(b)) buckets.set(b, []);
        buckets.get(b)!.push(edge);
      }
    }
  });
}

export function visibleTracks(start: number, end: number) {
  const edges = new Set<Edge>();
  for (let b = Math.floor(start / block); b <= Math.floor(end / block); b++) {
    for (const edge of buckets.get(b) ?? []) {
      if (edge.from <= end && edge.to >= start) edges.add(edge);
    }
  }
  return edges;
}

export function trackMarkup(edges: Iterable<Edge>, positions: RowOffsets, geometry: typeof state.layout) {
  const paths: string[] = [];
  const center = (row: number) => positions.center(row);
  for (const { from, to, track } of edges) {
    const highlighted = state.journeyHashes.has(track.childHash) && state.journeyHashes.has(track.parentHash);
    const opacity = state.journeyHashes.size && !highlighted ? '0.15' : '1';
    const weight = highlighted ? TRACK_WEIGHT + 1.5 : TRACK_WEIGHT;
    const path = track.isStash
      ? computeStashLoopPath(from, track.fromLane, track.fromLane + 1, geometry, center)
      : computeTrackPath(from, track.fromLane, to, track.toLane, geometry, center);
    paths.push(`<path d="${path}" stroke="${track.color}" stroke-width="${weight}" fill="none" ` +
      `stroke-linecap="round" stroke-dasharray="${track.isStash ? '4 3' : 'none'}" opacity="${opacity}"/>`);
  }
  return paths.join('');
}

export function rowCenter(index: number) { return rows.center(index); }

function renderVirtualRows(commits: VisualCommit[], anchor = rows.at(state.viewport.scrollTop),
  offset = state.viewport.scrollTop - rows.top(anchor)): void {
  const height = state.viewport.clientHeight || 600;
  const { startRow, endRow } = scroller.window(rows.top(anchor) + offset, height, layout.rowHeight, commits.length, rows);
  const mounted = commits.slice(startRow, endRow + 1);
  state.metaList.innerHTML = mounted.map((commit, index) => {
    const inJourney = state.journeyHashes.has(commit.hash);
    return renderMetaRow(commit, index + startRow, commit.hash === state.selectedHash,
      state.journeyHashes.size > 0 && !inJourney, inJourney);
  }).join('');

  // Read all wrapped heights before updating positions, keeping the first visible row anchored.
  const elements = Array.from(state.metaList.children) as HTMLElement[];
  rows.measure(startRow, elements.map(el => el.offsetHeight));
  const total = rows.top(commits.length);
  state.moreButton.style.top = total + 12 + 'px';
  state.scrollSpacer.style.height = total + (state.hasMore ? 56 : 0) + 'px';
  state.svgTrackLayer.style.height = total + 'px';
  state.svgTrackLayer.innerHTML = trackMarkup(visibleTracks(startRow, endRow), rows, layout);
  const stationFrags: string[] = [];
  for (let i = startRow; i <= endRow; i++) {
    const commit = commits[i];
    if (!commit) continue;

    elements[i - startRow].style.top = rows.top(i) + 'px';
    const cx = laneToX(commit.lane, layout);
    const cy = rows.center(i);
    const isSelected = commit.hash === state.selectedHash;
    const inJourney = state.journeyHashes.has(commit.hash);
    const isJourneyEnd = commit.hash === state.journeySource || commit.hash === state.journeyTarget;
    const dimmed = state.journeyHashes.size > 0 && !inJourney;

    stationFrags.push(renderStation(commit, i, cx, cy, isSelected, dimmed, isJourneyEnd));
  }

  state.stationLayer.innerHTML = stationFrags.join('');
  const nextTop = rows.top(anchor) + offset;
  if (nextTop !== state.viewport.scrollTop) state.viewport.scrollTop = nextTop;

  state.bindRowEvents();
}

/**
 * Station glyphs share one 20×20 box centred on the lane, so every type lines up on the track.
 *   commit     filled dot            merge   hollow ring
 *   branch tip dot with inner hole   stash   hollow diamond
 *   working    dashed ring
 * A neutral outer ring marks the selected commit and the ends of a planned route.
 */
function renderStation(
  commit: VisualCommit,
  displayRow: number,
  cx: number,
  cy: number,
  isSelected: boolean,
  dimmed: boolean,
  isJourneyEnd: boolean
): string {
  const c = commit.color;
  const ring = isSelected || isJourneyEnd
    ? `<circle cx="10" cy="10" r="8.5" fill="none" stroke="var(--gs-text)" stroke-width="1.5"/>`
    : '';
  const opacity = dimmed ? 'opacity:.25;' : '';
  const open = (inner: string, extra = '') =>
    `<svg class="gs-node${extra}" data-hash="${commit.hash}" data-row="${displayRow}" ` +
    `style="top:${cy - 10}px;left:${cx - 10}px;width:20px;height:20px;${opacity}" ` +
    `xmlns="http://www.w3.org/2000/svg">${ring}${inner}</svg>`;

  switch (commit.stationType) {
    case 'working_tree':
      return open(
        `<circle cx="10" cy="10" r="${STATION_R + 0.5}" fill="var(--gs-bg)" stroke="${c}" stroke-width="1.5" stroke-dasharray="3 2.5"/>`,
        ' gs-node-wt'
      );
    case 'merge':
      return open(`<circle cx="10" cy="10" r="${STATION_R}" fill="var(--gs-bg)" stroke="${c}" stroke-width="2"/>`);
    case 'branch_tip':
      return open(
        `<circle cx="10" cy="10" r="${STATION_R + 1}" fill="${c}" style="paint-order:stroke" stroke="var(--gs-bg)" stroke-width="2"/>` +
        `<circle cx="10" cy="10" r="2" fill="var(--gs-bg)"/>`
      );
    case 'stash':
      return open(`<path d="M10 3.5 16.5 10 10 16.5 3.5 10Z" fill="var(--gs-bg)" stroke="${c}" stroke-width="1.5" stroke-dasharray="3 2"/>`);
    default:
      return open(
        `<circle cx="10" cy="10" r="${STATION_R}" fill="${c}" style="paint-order:stroke" stroke="var(--gs-bg)" stroke-width="2"/>`
      );
  }
}

/** Compact, neutral ref chip. Tags get a dashed border, the checked-out branch a filled one. */
export function refBadge(ref: string): string {
  const isHead = ref.startsWith('HEAD');
  const isTag = ref.startsWith('tag:');
  let label = ref;
  if (isHead) label = ref.replace(/^HEAD\s*->\s*/, '') || 'HEAD';
  else if (isTag) label = ref.replace(/^tag:\s*/, '');
  const cls = 'gs-ref' + (isHead ? ' gs-ref--head' : '');
  const dash = isTag ? ' style="border-style:dashed"' : '';
  return `<span class="${cls}"${dash} title="${escapeHtml(ref)}"><span>${escapeHtml(label)}</span></span>`;
}

export function refBadges(refs: string[], max = refs.length): string {
  const shown = refs.slice(0, max).map(refBadge).join('');
  const rest = refs.length - max;
  return rest > 0
    ? shown + `<span class="gs-ref" title="${escapeHtml(refs.slice(max).join(', '))}"><span>+${rest}</span></span>`
    : shown;
}

function renderMetaRow(
  commit: VisualCommit,
  displayRow: number,
  isSelected: boolean,
  dimmed: boolean,
  inJourney: boolean
): string {
  const compact = state.layout.rowHeight < 32;
  const top = rows.top(displayRow);
  const cls = ['gs-row', compact && 'gs-row--compact', isSelected && 'is-selected', inJourney && !isSelected && 'is-route', dimmed && 'is-dim']
    .filter(Boolean).join(' ');
  const hash = escapeHtml(commit.shortHash);
  const author = escapeHtml(commit.authorName);
  const date = escapeHtml(commit.relativeDate);
  const subject = escapeHtml(commit.subject);
  const badges = commit.refs.length ? `<span class="gs-refs">${refBadges(commit.refs, 2)}</span>` : '';

  return (
    `<div class="${cls}" role="option" tabindex="0" aria-selected="${isSelected}" data-hash="${commit.hash}" data-row="${displayRow}" ` +
    `style="top:${top}px;min-height:${state.layout.rowHeight}px">` +
    `<div class="gs-row-main">` +
    (compact ? `<span class="gs-mono gs-hash">${hash}</span>` : '') +
    `<span class="gs-subject" title="${subject}">${subject}</span>${compact ? badges : ''}</div>` +
    (compact
      ? ''
      : `<div class="gs-row-meta"><span class="gs-mono">${hash}</span>` +
        `<span class="gs-author">${author}</span><span class="gs-mono">${date}</span>${badges}</div>`) +
    `</div>`
  );
}

export function onScroll(): void {
  if (!state.graphData || state.filteredCommits.length === 0 || state.currentEmptyState || previous !== state.filteredCommits) return;
  renderVirtualRows(state.filteredCommits);
}
