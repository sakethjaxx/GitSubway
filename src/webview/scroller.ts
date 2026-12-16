export class VirtualScroller {
  constructor(private readonly overscan = 10) {}

  window(scrollTop: number, height: number, rowHeight: number, count: number, rows?: RowOffsets) {
    return {
      startRow: Math.max(0, (rows?.at(scrollTop) ?? Math.floor(scrollTop / rowHeight)) - this.overscan),
      endRow: Math.min(count - 1, (rows ? rows.at(scrollTop + height) + 1 : Math.ceil((scrollTop + height) / rowHeight)) + this.overscan)
    };
  }
}

/** Unseen rows use the configured minimum until they enter the overscan window. */
export class RowOffsets {
  private offsets: number[];

  constructor(count: number, minimum: number) {
    this.offsets = Array.from({ length: count + 1 }, (_, i) => i * minimum);
  }

  top(row: number) { return this.offsets[row]; }
  center(row: number) { return Math.round((this.top(row) + this.top(row + 1)) / 2); }

  at(y: number) {
    let lo = 0, hi = this.offsets.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (this.top(mid) <= y) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  measure(start: number, heights: number[]) {
    const end = start + heights.length;
    const previousEnd = this.top(end);
    for (let i = start; i < end; i++) {
      this.offsets[i + 1] = this.top(i) + heights[i - start];
    }
    const delta = this.top(end) - previousEnd;
    if (delta) {
      for (let i = end + 1; i < this.offsets.length; i++) this.offsets[i] += delta;
    }
  }
}
