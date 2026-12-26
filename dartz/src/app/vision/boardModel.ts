import { RING } from "./board";

/** What a point of the board is painted with. */
export const PAINT = { dark: 0, light: 1, red: 2, green: 3, surround: 4 } as const;
export const PAINTS = 5;

/** Soft step from 0 to 1 around x = 0. */
const step = (x: number) => {
  const t = Math.min(1, Math.max(0, x * 0.4 + 0.5));
  return t * t * (3 - 2 * t);
};

/**
 * Share of each paint at a point of the ideal board when it is blurred by
 * `blur` (in board units). Red and black share the sectors of the 20.
 */
function paintAt(x: number, y: number, blur: number, out: Float64Array): void {
  const r = Math.hypot(x, y);
  // Distance to the closest wire between two sectors, positive within black sectors.
  const phase = Math.cos(10 * Math.atan2(x, y));
  const even = step((Math.asin(phase) * r) / 10 / blur);
  const inner = step((RING.innerBull - r) / blur);
  const bull = step((RING.outerBull - r) / blur) - inner;
  const board = step((RING.doubleOuter - r) / blur);
  const double = board - step((RING.doubleInner - r) / blur);
  const treble = step((RING.trebleOuter - r) / blur) - step((RING.trebleInner - r) / blur);
  const ring = double + treble;
  const single = board - ring - bull - inner;
  out[PAINT.dark] = single * even;
  out[PAINT.light] = single * (1 - even);
  out[PAINT.red] = ring * even + inner;
  out[PAINT.green] = ring * (1 - even) + bull;
  out[PAINT.surround] = 1 - board;
}

export interface ModelPoints {
  x: Float32Array;
  y: Float32Array;
  /** PAINTS values per point: share of each paint and its derivatives by x and y. */
  paint: Float32Array;
  dx: Float32Array;
  dy: Float32Array;
}

const cache = new Map<number, ModelPoints>();

/** Points of the ideal board that show how it is placed, i.e. those around its edges. */
export function modelPoints(blur: number): ModelPoints {
  const cached = cache.get(blur);
  if (cached) return cached;
  const spacing = Math.min(0.04, Math.max(0.016, blur * 0.9));
  const reach = 1 + Math.min(0.05, blur * 1.5);
  const [x, y, paint, dx, dy]: number[][] = [[], [], [], [], []];
  const at = new Float64Array(PAINTS);
  const [left, right, down, up] = [0, 0, 0, 0].map(() => new Float64Array(PAINTS));
  const e = blur * 0.25;
  const count = Math.round((Math.PI * reach * reach) / (spacing * spacing));
  for (let i = 0; i < count; i++) {
    // A sunflower pattern: even, but never in step with the rings and sectors.
    const r = reach * Math.sqrt((i + 0.5) / count);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    const px = r * Math.sin(a);
    const py = r * Math.cos(a);
    paintAt(px - e, py, blur, left);
    paintAt(px + e, py, blur, right);
    paintAt(px, py - e, blur, down);
    paintAt(px, py + e, blur, up);
    let slope = 0;
    for (let c = 0; c < PAINTS; c++) slope += Math.abs(right[c] - left[c]) + Math.abs(up[c] - down[c]);
    // A few flat points stay in, for the colours.
    if (slope / (2 * e) < 0.25 / blur && i % 6) continue;
    paintAt(px, py, blur, at);
    x.push(px);
    y.push(py);
    for (let c = 0; c < PAINTS; c++) {
      paint.push(at[c]);
      dx.push((right[c] - left[c]) / (2 * e));
      dy.push((up[c] - down[c]) / (2 * e));
    }
  }
  const points = {
    x: Float32Array.from(x),
    y: Float32Array.from(y),
    paint: Float32Array.from(paint),
    dx: Float32Array.from(dx),
    dy: Float32Array.from(dy),
  };
  cache.set(blur, points);
  return points;
}
