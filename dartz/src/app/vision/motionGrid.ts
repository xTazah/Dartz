import { VIEW_EXTENT } from "./board";
import type { BoardView, Frame, Homography } from "./types";

/** Cells per side; one is about 5 mm wide on a real board. */
export const GRID = 96;
/** Pixels that are averaged per cell and side. */
const SAMPLES = 3;

/** Brightness of the board in a coarse grid, straight from the frame: cheap enough for every frame. */
export type Snapshot = Float32Array;

export class MotionGrid {
  /** Pixel offsets in the frame, SAMPLES² per cell; -1 outside. */
  private offsets: Int32Array;
  private width: number;
  private height: number;

  constructor(h: Homography, { width, height }: { width: number; height: number }) {
    this.width = width;
    this.height = height;
    const n = GRID * SAMPLES;
    this.offsets = new Int32Array(GRID * GRID * SAMPLES * SAMPLES);
    for (let v = 0; v < n; v++) {
      for (let u = 0; u < n; u++) {
        const x = ((u + 0.5) / n) * 2 * VIEW_EXTENT - VIEW_EXTENT;
        const y = VIEW_EXTENT - ((v + 0.5) / n) * 2 * VIEW_EXTENT;
        const w = h[6] * x + h[7] * y + h[8];
        const px = Math.floor(((h[0] * x + h[1] * y + h[2]) / w) * width);
        const py = Math.floor(((h[3] * x + h[4] * y + h[5]) / w) * width);
        const cell = Math.floor(v / SAMPLES) * GRID + Math.floor(u / SAMPLES);
        const at = cell * SAMPLES * SAMPLES + (v % SAMPLES) * SAMPLES + (u % SAMPLES);
        this.offsets[at] = px >= 0 && py >= 0 && px < width && py < height ? (py * width + px) * 4 : -1;
      }
    }
  }

  fits({ width, height }: Frame): boolean {
    return width === this.width && height === this.height;
  }

  snapshot({ data }: Frame): Snapshot {
    const out = new Float32Array(GRID * GRID);
    const per = SAMPLES * SAMPLES;
    for (let c = 0, k = 0; c < out.length; c++) {
      let sum = 0;
      let outside = false;
      for (let j = 0; j < per; j++, k++) {
        const o = this.offsets[k];
        if (o < 0) outside = true;
        else sum += data[o] + data[o + 1] + data[o + 2];
      }
      out[c] = outside ? -1 : sum / (3 * per);
    }
    return out;
  }
}

/** The same grid of a straight view. */
export function snapshotOfView({ data, size }: BoardView): Snapshot {
  const out = new Float32Array(GRID * GRID);
  const cell = size / GRID;
  for (let c = 0; c < out.length; c++) {
    let sum = 0;
    let outside = false;
    for (let j = 0; j < SAMPLES * SAMPLES; j++) {
      const x = Math.floor(((c % GRID) + ((j % SAMPLES) + 0.5) / SAMPLES) * cell);
      const y = Math.floor((Math.floor(c / GRID) + (Math.floor(j / SAMPLES) + 0.5) / SAMPLES) * cell);
      const o = (y * size + x) * 4;
      if (!data[o + 3]) outside = true;
      else sum += data[o] + data[o + 1] + data[o + 2];
    }
    out[c] = outside ? -1 : sum / (3 * SAMPLES * SAMPLES);
  }
  return out;
}

export interface Change {
  /** 1 for every cell that is different. */
  cells: Uint8Array;
  /** Number of them. */
  count: number;
  /** Share of the cells on the board itself that are different. */
  share: number;
}

const BLOCKS = 6;
const BLOCK = GRID / BLOCKS;

/** Brightness by which a cell has to change at least to count as different. */
const LEAST_CHANGE = 5;
/** Largest median difference that can still come from the camera. */
const MOST_NOISE = 8;

/** Compares two snapshots; slow changes of the light across the board do not count. */
export function compareSnapshots(now: Snapshot, before: Snapshot): Change {
  // One gain per block, so that a dart or a hand in one corner does not spoil the rest.
  const gains: number[] = [];
  const ratios = new Float32Array(BLOCK * BLOCK);
  for (let b = 0; b < BLOCKS * BLOCKS; b++) {
    let n = 0;
    const [x0, y0] = [(b % BLOCKS) * BLOCK, Math.floor(b / BLOCKS) * BLOCK];
    for (let y = y0; y < y0 + BLOCK; y += 2) {
      for (let x = x0 + ((y >> 1) & 1); x < x0 + BLOCK; x += 2) {
        const i = y * GRID + x;
        if (now[i] >= 0 && before[i] >= 0) ratios[n++] = (now[i] + 6) / (before[i] + 6);
      }
    }
    gains.push(n > 8 ? ratios.slice(0, n).sort()[n >> 1] : 1);
  }
  const usual = [...gains].sort((a, b) => a - b)[gains.length >> 1];
  const cells = new Uint8Array(GRID * GRID);
  const expected = before.map((v, i) => {
    const local = gains[Math.floor(i / GRID / BLOCK) * BLOCKS + Math.floor((i % GRID) / BLOCK)];
    // A block that is covered altogether has a gain of its own that hides the cover.
    return (v + 6) * (Math.abs(Math.log(local / usual)) < 0.2 ? local : usual) - 6;
  });
  const noise = typicalError(now, expected, before);
  // No light does that: most of the board is covered, or gone.
  if (noise > MOST_NOISE) return { cells: cells.fill(1), count: cells.length, share: 1 };
  const threshold = Math.max(LEAST_CHANGE, 7 * noise);
  let [count, onBoard, all] = [0, 0, 0];
  for (let i = 0; i < cells.length; i++) {
    const x = i % GRID;
    const y = (i - x) / GRID;
    const inside = Math.hypot(x + 0.5 - GRID / 2, y + 0.5 - GRID / 2) < GRID / 2 / VIEW_EXTENT;
    if (inside) all++;
    if (now[i] < 0 || before[i] < 0) continue;
    if (Math.abs(now[i] - expected[i]) > threshold + expected[i] * 0.04) {
      cells[i] = 1;
      count++;
      if (inside) onBoard++;
    }
  }
  return { cells, count, share: onBoard / all };
}

/** Cells that differ in both comparisons. */
export function commonChange(a: Change, b: Change): Change {
  const cells = a.cells.map((v, i) => v & b.cells[i]);
  let count = 0;
  for (let i = 0; i < cells.length; i++) count += cells[i];
  return { cells, count, share: a.count ? (a.share * count) / a.count : 0 };
}

/** Median deviation, i.e. the noise of the camera: more in dim light. */
function typicalError(now: Snapshot, expected: Float32Array, before: Snapshot): number {
  const errors: number[] = [];
  for (let i = 0; i < now.length; i += 5) if (now[i] >= 0 && before[i] >= 0) errors.push(Math.abs(now[i] - expected[i]));
  return errors.length ? errors.sort((a, b) => a - b)[errors.length >> 1] : 0;
}
