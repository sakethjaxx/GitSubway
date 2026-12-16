import { DEFAULT_LAYOUT, type LayoutOptions } from '../graph/curveGeometry';
import type { TransitGraphData } from '../graph/graphComposer';
import type { VisualCommit } from '../graph/graphTypes';

export type EmptyStateType = 'no-repo' | 'empty-repo' | 'error' | null;
export type HostMessage =
  | { command: 'loading' }
  | { command: 'startJourney'; hash: string }
  | { command: 'updateHUD'; headBranch: string; aheadBehind: string }
  | { command: 'loadGraph'; data: TransitGraphData; layout?: LayoutOptions; repos?: string[];
      activeRepoPath?: string; hasMore?: boolean; warning?: string; isDegraded: boolean;
      headBranch?: string; aheadBehind?: string; emptyState?: EmptyStateType };

class MapState {
  hasMore = false;
  layout = DEFAULT_LAYOUT;
  moreButton!: HTMLButtonElement;
  bindRowEvents!: () => void;
  postToHost!: (msg: Record<string, unknown>) => void;
  allCommits: VisualCommit[] = [];
  filteredCommits: VisualCommit[] = [];
  graphData: TransitGraphData | null = null;
  selectedHash: string | null = null;
  journeySource: string | null = null;
  journeyTarget: string | null = null;
  journeyHashes: Set<string> = new Set();
  searchQuery = '';
  showExpressOnly = false;
  currentEmptyState: EmptyStateType = null;
  isDemoMode = false;

// ─── DOM References ──────────────────────────────────────────────────────────

  svgTrackLayer!: SVGSVGElement;
  stationLayer!: HTMLElement;
  metaList!: HTMLElement;
  viewport!: HTMLElement;
  scrollSpacer!: HTMLElement;
  inspectorDrawer!: HTMLElement;
  inspectorContent!: HTMLElement;
  searchInput!: HTMLInputElement;
  selector!: HTMLSelectElement;
  hudBranch!: HTMLElement;
  hudStatus!: HTMLElement;
  demoTag!: HTMLElement;
  exitDemoBtn!: HTMLElement;
  soundBtn!: HTMLElement;
  countEl!: HTMLElement;
  expressBtn!: HTMLButtonElement;
  clearFilterBtn!: HTMLButtonElement;
  actionButtons: HTMLButtonElement[] = [];
  syncControls: () => void = () => {};
  warningBanner!: HTMLElement;
  journeyPanel!: HTMLElement;
  journeyInfo!: HTMLElement;
  emptyStateContainer!: HTMLElement;
}

export const state = new MapState();

export function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
