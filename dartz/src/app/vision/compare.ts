import type { BoardView } from "./types";

/** Part of a view in pixels; the right and lower end are not included. */
export interface Region {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const wholeView = (size: number): Region => ({ left: 0, top: 0, right: size, bottom: size });

const BLOCKS = 10;
/** Brighter pixels tell the gain, darker ones the offset. */
const BRIGHT = 55;

/**
 * `reference` in the light of `view`: other exposure, white balance and lamps
 * are evened out from place to place. Only the region is filled in.
 */
export function relight(reference: BoardView, view: BoardView, region = wholeView(view.size)): BoardView {
  const { size } = view;
  const block = size / BLOCKS;
  const gains = [0, 1, 2].map(() => new Float32Array(BLOCKS * BLOCKS));
  const from = reference.data;
  const to = view.data;
  const ratios = [0, 1, 2].map(() => new Float32Array(1024));
  for (let b = 0; b < BLOCKS * BLOCKS; b++) {
    let n = 0;
    const x0 = (b % BLOCKS) * block;
    const y0 = Math.floor(b / BLOCKS) * block;
    for (let y = y0 + 1; y < y0 + block; y += 3) {
      for (let x = x0 + 1; x < x0 + block; x += 3) {
        const i = (y * size + x) * 4;
        // Edges would add noise: only places where the neighbours are alike.
        if (!from[i + 3] || !to[i + 3] || from[i + 1] < BRIGHT || Math.abs(from[i + 1] - from[i + 9]) > 12) continue;
        for (let k = 0; k < 3; k++) ratios[k][n] = (to[i + k] + 1) / (from[i + k] + 1);
        n++;
      }
    }
    for (let k = 0; k < 3; k++) gains[k][b] = n > 25 ? middle(ratios[k], n) : 0;
  }
  const smooth = gains.map(smoothBlocks);

  const data = new Uint8ClampedArray(from.length);
  const row = [new Float32Array(size), new Float32Array(size), new Float32Array(size)];
  for (let y = region.top; y < region.bottom; y++) {
    for (let k = 0; k < 3; k++) interpolateRow(smooth[k], y / block - 0.5, block, row[k]);
    for (let x = region.left, i = (y * size + x) * 4; x < region.right; x++, i += 4) {
      data[i] = from[i] * row[0][x];
      data[i + 1] = from[i + 1] * row[1][x];
      data[i + 2] = from[i + 2] * row[2][x];
      data[i + 3] = from[i + 3];
    }
  }
  removeOffset(data, to, size, region);
  return { data, size };
}

const middle = (values: Float32Array, n: number) => values.slice(0, n).sort()[n >> 1];

/** Median of each block and its neighbours: a dart or a shadow in one of them has no say. */
function smoothBlocks(gain: Float32Array): Float32Array {
  const known = gain.filter((g) => g > 0);
  const usual = known.length ? middle(known, known.length) : 1;
  return gain.map((_, b) => {
    const [x, y] = [b % BLOCKS, Math.floor(b / BLOCKS)];
    const near: number[] = [];
    for (let v = Math.max(0, y - 1); v <= Math.min(BLOCKS - 1, y + 1); v++) {
      for (let u = Math.max(0, x - 1); u <= Math.min(BLOCKS - 1, x + 1); u++) {
        const g = gain[v * BLOCKS + u];
        if (g > 0) near.push(g);
      }
    }
    near.sort((a, c) => a - c);
    return near.length > 2 ? near[near.length >> 1] : usual;
  });
}

function interpolateRow(gain: Float32Array, v: number, block: number, out: Float32Array): void {
  const y = Math.min(BLOCKS - 1.001, Math.max(0, v));
  const iy = Math.floor(y);
  const fy = y - iy;
  for (let i = 0; i < out.length; i++) {
    const x = Math.min(BLOCKS - 1.001, Math.max(0, (i + 0.5) / block - 0.5));
    const ix = Math.floor(x);
    const fx = x - ix;
    const o = iy * BLOCKS + ix;
    out[i] =
      (gain[o] * (1 - fx) + gain[o + 1] * fx) * (1 - fy) + (gain[o + BLOCKS] * (1 - fx) + gain[o + BLOCKS + 1] * fx) * fy;
  }
}

/** Haze and other black levels: what is left between the dark parts of both. */
function removeOffset(data: Uint8ClampedArray, target: Uint8ClampedArray, size: number, region: Region): void {
  const counts = [0, 1, 2].map(() => new Uint32Array(511));
  let n = 0;
  for (let y = region.top; y < region.bottom; y += 3) {
    for (let x = region.left + (y % 5), i = (y * size + x) * 4; x < region.right; x += 5, i += 20) {
      if (!data[i + 3] || !target[i + 3] || data[i + 1] > BRIGHT) continue;
      n++;
      for (let k = 0; k < 3; k++) counts[k][target[i + k] - data[i + k] + 255]++;
    }
  }
  if (n < 200) return;
  const [r, g, b] = counts.map((histogram) => {
    let v = 0;
    for (let sum = histogram[0]; sum < n / 2; sum += histogram[++v]);
    return v - 255;
  });
  if (!r && !g && !b) return;
  for (let y = region.top; y < region.bottom; y++) {
    for (let i = (y * size + region.left) * 4, end = (y * size + region.right) * 4; i < end; i += 4) {
      data[i] += r * (1 - data[i] / 255);
      data[i + 1] += g * (1 - data[i + 1] / 255);
      data[i + 2] += b * (1 - data[i + 2] / 255);
    }
  }
}

export interface Difference {
  size: number;
  region: Region;
  /** How far each pixel is from anything the reference has around there, 0..255. */
  strength: Uint8Array;
  /** 1 where the pixel is merely darker than the reference, as in a shadow. */
  shade: Uint8Array;
}

/** Same colour, only darker. A dart in front of the board changes the colour or is much darker. */
export function isShade(view: Uint8ClampedArray, reference: Uint8ClampedArray, i: number): boolean {
  const r = (view[i] + 4) / (reference[i] + 4);
  const g = (view[i + 1] + 4) / (reference[i + 1] + 4);
  const b = (view[i + 2] + 4) / (reference[i + 2] + 4);
  const most = Math.max(r, g, b);
  const least = Math.min(r, g, b);
  return most < 1 && least > 0.18 && most - least < 0.1 + 0.12 * most;
}

/**
 * How far a pixel is from everything the reference has within `reach` pixels,
 * which forgives wires that are not quite in place. x and y have to be at
 * least `reach` away from the border.
 */
export function excess(view: BoardView, reference: BoardView, x: number, y: number, reach: number): number {
  const a = view.data;
  const b = reference.data;
  const row = view.size * 4;
  const i = y * row + x * 4;
  if (!a[i + 3] || !b[i + 3]) return 0;
  let sum = 0;
  for (let k = i; k < i + 3; k++) {
    const v = a[k];
    // Most pixels are close to the one below them.
    if (Math.abs(v - b[k]) < 6) continue;
    let low = 255;
    let high = 0;
    for (let r = k - row * reach; r <= k + row * reach; r += row) {
      for (let c = r - 4 * reach; c <= r + 4 * reach; c += 4) {
        if (b[c] < low) low = b[c];
        if (b[c] > high) high = b[c];
      }
    }
    if (v < low) sum += low - v;
    else if (v > high) sum += v - high;
  }
  return sum;
}

/** What is in the view but not in the reference. */
export function difference(view: BoardView, reference: BoardView, reach: number, region = wholeView(view.size)): Difference {
  const { size } = view;
  const strength = new Uint8Array(size * size);
  const shade = new Uint8Array(size * size);
  for (let y = Math.max(reach, region.top); y < Math.min(size - reach, region.bottom); y++) {
    for (let x = Math.max(reach, region.left); x < Math.min(size - reach, region.right); x++) {
      const v = excess(view, reference, x, y, reach);
      if (v === 0) continue;
      const i = y * size + x;
      strength[i] = Math.min(255, v);
      if (isShade(view.data, reference.data, i * 4)) shade[i] = 1;
    }
  }
  return { size, region, strength, shade };
}

/** Pixels that differ in both comparisons. */
export function commonDifference(a: Difference, b: Difference): Difference {
  const strength = a.strength.map((v, i) => Math.min(v, b.strength[i]));
  return { ...a, strength, shade: a.shade.map((v, i) => v & b.shade[i]) };
}
