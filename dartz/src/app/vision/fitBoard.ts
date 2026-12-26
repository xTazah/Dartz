import { PAINT, PAINTS, modelPoints, type ModelPoints } from "./boardModel";
import { sampleRgb, solve, type Pyramid } from "./image";
import type { Frame, Homography } from "./types";

/** Diameter-independent scale of the board in the picture: pixels per board unit along the longer axis. */
export function boardScale(h: Homography, width: number): number {
  const [x0, y0, w] = [h[2] / h[8], h[5] / h[8], h[8]];
  // Jacobian at the centre.
  const a = (h[0] - x0 * h[6]) / w;
  const b = (h[1] - x0 * h[7]) / w;
  const c = (h[3] - y0 * h[6]) / w;
  const d = (h[4] - y0 * h[7]) / w;
  const s = a * a + b * b + c * c + d * d;
  const det = a * d - b * c;
  return Math.sqrt((s + Math.sqrt(Math.max(0, s * s - 4 * det * det))) / 2) * width;
}

/** h * (I + d): moves the board within its own plane before it is projected. */
function nudge(h: Homography, d: ArrayLike<number>): Homography {
  const m = [1 + d[0], d[1], d[2], d[3], 1 + d[4], d[5], d[6], d[7], 1];
  const out = new Array(9).fill(0);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) out[r * 3 + c] += h[r * 3 + k] * m[k * 3 + c];
  return out.map((v) => v / out[8]) as Homography;
}

/** Terms of the brightness of a paint across the board: constant, x and y. */
const TERMS = 3;
/** The colours of the paints in this picture: PAINTS x TERMS x RGB. */
export type Palette = Float64Array;

/** Fits what each paint looks like in this light, with a gradient across the board. */
function fitPalette(p: ModelPoints, rgb: Float32Array, weight: Float32Array): Palette {
  const palette = new Float64Array(PAINTS * TERMS * 3);
  const a = new Float64Array(TERMS * TERMS);
  const b = new Float64Array(TERMS);
  for (let c = 0; c < PAINTS; c++) {
    const sums = new Float64Array(6);
    const right = new Float64Array(TERMS * 3);
    for (let i = 0; i < p.x.length; i++) {
      const share = p.paint[i * PAINTS + c];
      if (share < 0.85 || weight[i] === 0) continue;
      const w = weight[i];
      const [x, y] = [p.x[i], p.y[i]];
      sums[0] += w;
      sums[1] += w * x;
      sums[2] += w * y;
      sums[3] += w * x * x;
      sums[4] += w * x * y;
      sums[5] += w * y * y;
      for (let k = 0; k < 3; k++) {
        const v = w * rgb[i * 3 + k];
        right[k] += v;
        right[3 + k] += v * x;
        right[6 + k] += v * y;
      }
    }
    if (sums[0] < 1) continue;
    const ridge = sums[0] * 0.02;
    for (let k = 0; k < 3; k++) {
      a.set([sums[0], sums[1], sums[2], sums[1], sums[3] + ridge, sums[4], sums[2], sums[4], sums[5] + ridge]);
      b.set([right[k], right[3 + k], right[6 + k]]);
      if (!solve(a, b, TERMS)) continue;
      for (let t = 0; t < TERMS; t++) palette[(c * TERMS + t) * 3 + k] = b[t];
    }
  }
  return palette;
}

export function paletteColour(palette: Palette, paint: number, x: number, y: number, k: number): number {
  const i = paint * TERMS * 3 + k;
  return palette[i] + palette[i + 3] * x + palette[i + 6] * y;
}

export interface Fit {
  homography: Homography;
  palette: Palette;
  /** Mean deviation from the ideal board relative to its contrast; 0 = perfect. */
  residual: number;
}

/** What the ideal board looks like at each point in these colours, and its slope by x and y: 9 values per point. */
function render(p: ModelPoints, palette: Palette, out: Float32Array): void {
  for (let i = 0; i < p.x.length; i++) {
    const x = p.x[i];
    const y = p.y[i];
    out.fill(0, i * 9, i * 9 + 9);
    for (let c = 0; c < PAINTS; c++) {
      const share = p.paint[i * PAINTS + c];
      const dx = p.dx[i * PAINTS + c];
      const dy = p.dy[i * PAINTS + c];
      if (share === 0 && dx === 0 && dy === 0) continue;
      for (let k = 0; k < 3; k++) {
        const o = c * 9 + k;
        const colour = palette[o] + palette[o + 3] * x + palette[o + 6] * y;
        out[i * 9 + k] += share * colour;
        out[i * 9 + 3 + k] += dx * colour;
        out[i * 9 + 6 + k] += dy * colour;
      }
    }
  }
}

/** One least squares step towards the ideal picture; null when it cannot be told where to go. */
function solveStep(p: ModelPoints, ideal: Float32Array, rgb: Float32Array, weight: Float32Array): Float64Array | null {
  const hessian = new Float64Array(64);
  const move = new Float64Array(8);
  const j = new Float64Array(8);
  for (let i = 0; i < p.x.length; i++) {
    const w = weight[i];
    if (w < 0.01) continue;
    const x = p.x[i];
    const y = p.y[i];
    for (let k = 0; k < 3; k++) {
      const gx = ideal[i * 9 + 3 + k];
      const gy = ideal[i * 9 + 6 + k];
      const g = gx * x + gy * y;
      j[0] = gx * x;
      j[1] = gx * y;
      j[2] = gx;
      j[3] = gy * x;
      j[4] = gy * y;
      j[5] = gy;
      j[6] = -g * x;
      j[7] = -g * y;
      const e = w * (rgb[i * 3 + k] - ideal[i * 9 + k]);
      for (let r = 0; r < 8; r++) {
        const v = j[r] * w;
        move[r] += j[r] * e;
        for (let c = r; c < 8; c++) hessian[r * 8 + c] += v * j[c];
      }
    }
  }
  let trace = 0;
  for (let r = 0; r < 8; r++) trace += hessian[r * 9];
  for (let r = 0; r < 8; r++) {
    hessian[r * 9] += trace * 1e-5;
    for (let c = 0; c < r; c++) hessian[r * 8 + c] = hessian[c * 8 + r];
  }
  return solve(hessian, move, 8) ? move : null;
}

/**
 * Moves the homography until the picture matches the ideal board (inverse
 * compositional Lucas-Kanade). Darts, hands and glare are outliers and lose
 * their weight.
 */
export function fitAtBlur(image: Frame, start: Homography, blur: number, iterations: number): Fit {
  const points = modelPoints(blur);
  const n = points.x.length;
  const rgb = new Float32Array(n * 3);
  const weight = new Float32Array(n).fill(1);
  const errors = new Float32Array(n);
  const sorted = new Float32Array(n);
  const ideal = new Float32Array(n * 9);
  let h = start;
  let palette: Palette = new Float64Array(PAINTS * TERMS * 3);

  for (let it = 0; ; it++) {
    let count = 0;
    for (let i = 0; i < n; i++) {
      const x = points.x[i];
      const y = points.y[i];
      const w = h[6] * x + h[7] * y + h[8];
      const seen = sampleRgb(image, (h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w, rgb, i * 3);
      weight[i] = seen ? Math.max(weight[i], 0.01) : 0;
      if (seen) count++;
    }
    if (count < n * 0.4) return { homography: start, palette, residual: 1 };
    if (it < 3 || it >= iterations) {
      palette = fitPalette(points, rgb, weight);
      render(points, palette, ideal);
    }

    // Robust weights from the deviation of each point.
    count = 0;
    for (let i = 0; i < n; i++) {
      if (weight[i] === 0) continue;
      const e =
        Math.abs(ideal[i * 9] - rgb[i * 3]) +
        Math.abs(ideal[i * 9 + 1] - rgb[i * 3 + 1]) +
        Math.abs(ideal[i * 9 + 2] - rgb[i * 3 + 2]);
      errors[i] = e;
      sorted[count++] = e;
    }
    if (it >= iterations) return { homography: h, palette, residual: residual(palette, sorted, count) };
    const scale = Math.max(6, median(sorted, count) * 1.5);
    for (let i = 0; i < n; i++) {
      if (weight[i] === 0) continue;
      const q = errors[i] / (3 * scale);
      weight[i] = q < 1 ? (1 - q * q) ** 2 : 0.001;
    }

    const move = solveStep(points, ideal, rgb, weight);
    if (!move) return { homography: start, palette, residual: 1 };
    // The picture shows the ideal board moved by the solution, so the homography has to move the other way.
    let most = 0;
    for (let r = 0; r < 8; r++) most = Math.max(most, Math.abs(move[r]));
    const limit = Math.min(1, (blur * 1.5) / most);
    h = nudge(h, move.map((v) => -v * limit));
    if (most < blur * 0.004) iterations = 0;
  }
}

/** Mean deviation relative to the contrast between black and white sectors. */
function residual(palette: Palette, errors: Float32Array, count: number): number {
  let contrast = 0;
  for (let k = 0; k < 3; k++) {
    contrast += Math.abs(paletteColour(palette, PAINT.light, 0, 0, k) - paletteColour(palette, PAINT.dark, 0, 0, k));
  }
  let sum = 0;
  for (let i = 0; i < count; i++) sum += Math.min(errors[i], contrast);
  return contrast > 0 ? sum / count / contrast : 1;
}

export function median(values: Float32Array, count = values.length): number {
  const part = values.slice(0, count).sort();
  return count ? part[count >> 1] : 0;
}

/** Coarse to fine. `coarsest` is the blur to start with: about how far off the start may be, in board units. */
export function fitBoard(pyramid: Pyramid, start: Homography, coarsest: number): Fit {
  const px = boardScale(start, pyramid.frame.width);
  let fit: Fit = { homography: start, palette: new Float64Array(0), residual: 1 };
  const finest = Math.max(0.008, 1.2 / px);
  for (let blur = coarsest; ; blur = Math.max(finest, blur / 2.2)) {
    fit = fitAtBlur(pyramid.levelFor(blur * px, 2.2), fit.homography, blur, blur > finest ? 7 : 6);
    if (blur <= finest) return fit;
  }
}
