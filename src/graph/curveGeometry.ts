/**
 * GitSubway Cubic Bezier Track Geometry Engine
 *
 * Computes SVG path data for subway track segments between commit stations.
 *
 * Design tokens (from PRD §5.1):
 *   ROW_HEIGHT    = 40px  (vertical spacing per commit row)
 *   LANE_WIDTH    = 24px  (horizontal separation between lanes)
 *   STATION_R     = 5px   (station circle radius)
 *
 * Path Types:
 *   Straight  (x1 === x2): SVG <line> — simple M x y L x y
 *   Diagonal  (x1 !== x2): Cubic Bezier ensuring vertical entry/exit at stations
 *     P0 = (x1, y1)                       — source station center
 *     P1 = (x1, y1 + Δy/2)               — vertical exit control point
 *     P2 = (x2, y1 + Δy/2)               — horizontal transition control point
 *     P3 = (x2, y2)                       — target station center
 */

export const ROW_HEIGHT = 40;    // px: vertical spacing per commit row
export const LANE_WIDTH = 24;    // px: horizontal column separation
export const STATION_R = 5;      // px: station circle radius
export const TRACK_WEIGHT = 2.5; // px: stroke width

/** Design token color palette (from PRD §5.1) */
export const TRACK_COLORS: readonly string[] = [
  '#38BDF8', // index 0: Trunk/Primary  (sky blue)
  '#A855F7', // index 1: Feature 1      (purple)
  '#22C55E', // index 2: Feature 2      (green)
  '#F59E0B', // index 3: Hotfix         (amber)
  '#EC4899', // index 4: Staging        (pink)
  '#06B6D4', // index 5: Release        (cyan)
] as const;

/**
 * Converts a lane index (0-based) to a pixel x-coordinate for the station center.
 * Offset by station radius so the leftmost lane is not clipped at x=0.
 */
export function laneToX(lane: number): number {
  return STATION_R + lane * LANE_WIDTH;
}

/**
 * Converts a row index (0-based, 0 = newest) to a pixel y-coordinate for the station center.
 * Offset by half row-height to center the station within its row.
 */
export function rowToY(row: number): number {
  return Math.round(ROW_HEIGHT / 2) + row * ROW_HEIGHT;
}

/**
 * Returns the hex color string for a given color index.
 */
export function colorForIndex(colorIndex: number): string {
  return TRACK_COLORS[colorIndex % TRACK_COLORS.length];
}

/**
 * Computes the SVG path data string for a transit track segment between
 * a child commit (childRow, childLane) and its parent commit (parentRow, parentLane).
 *
 * Uses a straight `<line>` when lanes match, or a smooth S-curve Bezier when lanes differ.
 *
 * @param childRow  - Row of the child commit (smaller = newer)
 * @param childLane - Lane (column) of the child commit
 * @param parentRow - Row of the parent commit (larger = older)
 * @param parentLane - Lane (column) of the parent commit
 * @returns SVG path `d` attribute string
 */
export function computeTrackPath(
  childRow: number,
  childLane: number,
  parentRow: number,
  parentLane: number
): string {
  const x1 = laneToX(childLane);
  const y1 = rowToY(childRow);
  const x2 = laneToX(parentLane);
  const y2 = rowToY(parentRow);

  if (x1 === x2) {
    // Straight vertical track
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }

  // Cubic Bezier — vertical exits at both ends, horizontal transition in middle
  const dy = y2 - y1;
  const cp1x = x1;
  const cp1y = y1 + dy / 2;
  const cp2x = x2;
  const cp2y = y1 + dy / 2;

  return `M ${x1} ${y1} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${x2} ${y2}`;
}

/**
 * Computes a dashed SVG path for stash "loop" entries.
 * A stash loops out from the base commit and rejoins it.
 *
 * @param baseRow  - Row of the stash base commit
 * @param baseLane - Lane of the stash base commit
 * @param stashLane - Temporary lane index for the stash arc
 * @returns SVG path `d` string for the stash outward arc
 */
export function computeStashLoopPath(
  baseRow: number,
  baseLane: number,
  stashLane: number
): string {
  const bx = laneToX(baseLane);
  const by = rowToY(baseRow);
  const sx = laneToX(stashLane);

  // A small arc going half a row above then rejoining
  const halfRow = ROW_HEIGHT / 2;
  const midY = by - halfRow;

  return (
    `M ${bx} ${by} ` +
    `C ${bx} ${midY}, ${sx} ${midY}, ${sx} ${by} ` +
    `C ${sx} ${midY}, ${bx} ${midY}, ${bx} ${by}`
  );
}

/**
 * Total SVG canvas dimensions for a given number of rows and max lane.
 */
export function canvasDimensions(totalRows: number, maxLane: number): { width: number; height: number } {
  return {
    width: laneToX(maxLane) + STATION_R + LANE_WIDTH,
    height: totalRows * ROW_HEIGHT
  };
}

