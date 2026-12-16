import type { RawCommit } from '../git/gitTypes';

export type StationType = 'normal' | 'merge' | 'branch_tip' | 'stash' | 'working_tree';

export interface SubwayTrack {
  childHash: string;
  parentHash: string;
  fromLane: number;
  fromRow: number;
  toLane: number;
  toRow: number;
  pathData: string; // SVG path "M ... C ..." or "M ... L ..."
  color: string;    // Hex or CSS var token
  isStash: boolean; // Dashed loop
}

export interface StationNode {
  hash: string;
  row: number;
  lane: number;
  type: StationType;
  color: string;
  label?: string;
}

export interface VisualCommit extends RawCommit {
  row: number;
  lane: number;
  color: string;
  stationType: StationType;
  tracks: SubwayTrack[]; // outbound tracks linking to parents
}

export interface TransitPathResult {
  sourceHash: string;
  targetHash: string;
  stops: VisualCommit[];
  interchanges: VisualCommit[];
  linesTraversed: string[];
}
