import type { Frame } from "./types";

/** Half the size, each pixel the mean of four. */
function halve({ data, width, height }: Frame): Frame {
  const w = width >> 1;
  const h = height >> 1;
  const out = new Uint8ClampedArray(w * h * 4);
  const row = width * 4;
  for (let y = 0, o = 0; y < h; y++) {
    for (let x = 0, i = y * 2 * row; x < w; x++, i += 8, o += 4) {
      out[o] = (data[i] + data[i + 4] + data[i + row] + data[i + row + 4] + 2) >> 2;
      out[o + 1] = (data[i + 1] + data[i + 5] + data[i + row + 1] + data[i + row + 5] + 2) >> 2;
      out[o + 2] = (data[i + 2] + data[i + 6] + data[i + row + 2] + data[i + row + 6] + 2) >> 2;
      out[o + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}

/** The frame in ever smaller sizes; levels are only computed when asked for. */
export class Pyramid {
  private levels: Frame[];

  constructor(readonly frame: Frame) {
    this.levels = [frame];
  }

  level(n: number): Frame {
    while (this.levels.length <= n) {
      const last = this.levels[this.levels.length - 1];
      if (Math.min(last.width, last.height) < 32) break;
      this.levels.push(halve(last));
    }
    return this.levels[Math.min(n, this.levels.length - 1)];
  }

  /** The level on which something of `size` pixels in the full frame shrinks to about `target` pixels. */
  levelFor(size: number, target: number): Frame {
    return this.level(Math.max(0, Math.round(Math.log2(size / target))));
  }
}

/** Bilinear RGB at a position given in widths of the frame; false when outside. */
export function sampleRgb(
  { data, width, height }: Frame,
  x: number,
  y: number,
  out: Float32Array | Float64Array,
  o: number,
): boolean {
  const px = x * width - 0.5;
  const py = y * width - 0.5;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  if (!(ix >= 0 && iy >= 0 && ix < width - 1 && iy < height - 1)) return false;
  const fx = px - ix;
  const fy = py - iy;
  const a = (1 - fx) * (1 - fy);
  const b = fx * (1 - fy);
  const c = (1 - fx) * fy;
  const d = fx * fy;
  const i = (iy * width + ix) * 4;
  const j = i + width * 4;
  out[o] = data[i] * a + data[i + 4] * b + data[j] * c + data[j + 4] * d;
  out[o + 1] = data[i + 1] * a + data[i + 5] * b + data[j + 1] * c + data[j + 5] * d;
  out[o + 2] = data[i + 2] * a + data[i + 6] * b + data[j + 2] * c + data[j + 6] * d;
  return true;
}

/** Solves a linear system in place, the result ends up in b; false when it is singular. */
export function solve(a: Float64Array, b: Float64Array, n: number): boolean {
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r * n + col]) > Math.abs(a[pivot * n + col])) pivot = r;
    const p = a[pivot * n + col];
    if (!(Math.abs(p) > 1e-12)) return false;
    if (pivot !== col) {
      for (let c = 0; c < n; c++) [a[col * n + c], a[pivot * n + c]] = [a[pivot * n + c], a[col * n + c]];
      [b[col], b[pivot]] = [b[pivot], b[col]];
    }
    for (let r = col + 1; r < n; r++) {
      const f = a[r * n + col] / p;
      if (f === 0) continue;
      for (let c = col; c < n; c++) a[r * n + c] -= f * a[col * n + c];
      b[r] -= f * b[col];
    }
  }
  for (let col = n - 1; col >= 0; col--) {
    for (let c = col + 1; c < n; c++) b[col] -= a[col * n + c] * b[c];
    b[col] /= a[col * n + col];
  }
  return true;
}
