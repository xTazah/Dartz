import { VIEW_EXTENT } from "./board";
import { excess, isShade } from "./compare";
import { alongDart, type Streak } from "./findDarts";
import type { CameraPose } from "./pose";
import type { BoardPoint, BoardView } from "./types";

/** Stretch of the dart that its axis is taken from: barrel and shaft, not the flights. */
const AXIS = [0.1, 0.6];
/** How far the real tip may be from the one of the rough search, in board units. */
const SEARCH = [-0.3, 0.3];

/** How far the rough search is off at times, and the stretch in front of and behind the tip that is compared. */
const DOUBT = 0.12;
const REACH = 0.1;
/** Share of the contrast of the point that counts as fully visible. */
const CLEAR_SHARE = 0.75;
/** Usual length of a steel point outside the board. */
const POINT_LENGTH = 0.135;
/** Pixels per board unit along the dart from which on its parts can be told apart. */
const CLEAR_STRETCH = 80;

/** Steel points are 2.3 mm thick. */
const POINT_RADIUS = 1.15 / 170;
/** The barrel changes the picture 3 pixels next to its axis at least this much of what it does on it. */
const THICK = 0.4;
/** Within one colour of the board values differ by less than this. */
const FLAT = 45;

export interface RefinedTip {
  tip: BoardPoint;
  /** Unit vector along the dart, from the tip to the tail. */
  direction: BoardPoint;
  /** How clearly the point stands out from what is in front of it. */
  clarity: number;
  /** Only the barrel was seen, and the tip is about where the point should end. */
  hidden: boolean;
}

/**
 * Finds the tip to a fraction of a pixel in the full view. `reference` is the board without
 * this dart; when the camera has not moved since, differences on wires count as well.
 */
export function refineTip(
  view: BoardView,
  reference: BoardView,
  streak: Streak,
  pose: CameraPose,
  sameCamera: boolean,
): RefinedTip | null {
  const { size } = view;
  const scale = size / (2 * VIEW_EXTENT);
  const toPixel = (p: BoardPoint) => ({ x: p.x * scale + size / 2 - 0.5, y: size / 2 - p.y * scale - 0.5 });
  const strength = (x: number, y: number): number => {
    const px = Math.round(x);
    const py = Math.round(y);
    if (!(px > 0 && py > 0 && px < size - 1 && py < size - 1)) return 0;
    const v = Math.min(120, excess(view, reference, px, py, sameCamera ? 0 : 1));
    return v && isShade(view.data, reference.data, (py * size + px) * 4) ? v * 0.35 : v;
  };

  const start = toPixel(alongDart(streak, AXIS[0], pose));
  const end = toPixel(alongDart(streak, AXIS[1], pose));
  let length = Math.hypot(end.x - start.x, end.y - start.y);
  if (length < 6) return null;
  let axis: Axis = { x: start.x, y: start.y, dx: (end.x - start.x) / length, dy: (end.y - start.y) / length };

  // Centre line of what is there, looking ever closer.
  for (const reach of [8, 5, 4]) {
    let [w0, w1, w2, v0, v1] = [0, 0, 0, 0, 0];
    for (let u = 0; u <= length; u++) {
      let sum = 0;
      let centre = 0;
      for (let v = -reach; v <= reach; v++) {
        const s = strength(axis.x + axis.dx * u - axis.dy * v, axis.y + axis.dy * u + axis.dx * v);
        sum += s;
        centre += s * v;
      }
      if (sum < 40) continue;
      const w = Math.min(sum, 300);
      const v = centre / sum;
      w0 += w;
      w1 += w * u;
      w2 += w * u * u;
      v0 += w * v;
      v1 += w * u * v;
    }
    const det = w0 * w2 - w1 * w1;
    if (!(det > 1e-6 * w0 * w0)) return null;
    const slope = (w0 * v1 - w1 * v0) / det;
    const offset = (v0 - slope * w1) / w0;
    const n = Math.hypot(1, slope);
    axis = {
      x: axis.x - axis.dy * offset,
      y: axis.y + axis.dx * offset,
      dx: (axis.dx - axis.dy * slope) / n,
      dy: (axis.dy + axis.dx * slope) / n,
    };
  }

  const near = toPixel(alongDart(streak, SEARCH[1], pose));
  const far = toPixel(alongDart(streak, SEARCH[0], pose));
  const along = (p: { x: number; y: number }) => (p.x - axis.x) * axis.dx + (p.y - axis.y) * axis.dy;
  const from = Math.floor(along(far));
  length = Math.ceil(along(near)) - from;
  if (length < 8) return null;
  const { point, body, weight } = pointProfile(view, reference, axis, from, length, sameCamera);
  // Pixels per board unit of length along this dart.
  const stretch = (along(toPixel(alongDart(streak, 0.17, pose))) - along(toPixel(streak.tip))) / 0.17;
  const expected = along(toPixel(streak.tip)) - from;
  const begin = findStart(point, weight, expected, stretch, DOUBT);
  // Grey on grey the point may be invisible, and the dart seems to begin with its barrel.
  // With a camera that moved in between, less of the barrel and of the point is certain.
  const barrel = barrelStart(body, point, begin.tip, stretch, sameCamera ? 0.85 : 0.5);
  const hidden = barrel !== null && stretch > CLEAR_STRETCH && barrel - begin.tip < (sameCamera ? 0.045 : 0.07) * stretch;
  const tip = hidden ? findStart(point, weight, barrel - POINT_LENGTH * stretch, stretch, 0.04).tip : begin.tip;

  // Blur smears the end; the tip is where half of the contrast of the point is reached.
  const level = quantile(point.slice(tip + 2, Math.min(length, tip + 9)), 0.5) / 2;
  let edge = tip;
  while (edge < tip + 5 && edge < length && point[edge] < level) edge++;
  const before = edge > 0 ? point[edge - 1] : 0;
  const rising = point[edge] > level && point[edge] > before;
  const u = from + edge - (rising ? Math.min(1, (point[edge] - level) / (point[edge] - before)) : 0);
  // What shows is the near side of the point, its axis enters the board a little further on.
  const centre = u + POINT_RADIUS * scale;
  const pixel = { x: axis.x + axis.dx * centre, y: axis.y + axis.dy * centre };
  return {
    tip: { x: (pixel.x + 0.5 - size / 2) / scale, y: (size / 2 - pixel.y - 0.5) / scale },
    direction: { x: axis.dx, y: -axis.dy },
    clarity: begin.clarity,
    hidden,
  };
}

/**
 * Where the dart begins: the place with the least in front of it and the most
 * behind it. Values are cut off low, so that the thin grey point counts as much
 * as the thick barrel behind it.
 */
function findStart(
  point: Float32Array,
  weight: Float32Array,
  expected: number,
  stretch: number,
  doubt: number,
): { tip: number; clarity: number } {
  const front = point.filter((_, i) => i < expected - 0.08 * stretch && weight[i] > 0);
  const noise = front.length ? quantile(front, 0.5) : 0;
  // Blur and shadows reach a little further than the point, but are much fainter than it.
  const [from, to] = [Math.max(0, Math.round(expected)), Math.max(8, Math.round(expected + 0.12 * stretch))];
  const usual = quantile(point.slice(from, to), 0.5);
  const enough = Math.max(24, noise * 4, usual * CLEAR_SHARE);
  const sums = new Float32Array(point.length + 1);
  const weights = new Float32Array(point.length + 1);
  for (let i = 0; i < point.length; i++) {
    sums[i + 1] = sums[i] + weight[i] * Math.min(1, point[i] / enough);
    weights[i + 1] = weights[i] + weight[i];
  }
  // Without anything to go by a stretch counts as half and half.
  const mean = (a: number, b: number) => (sums[b] - sums[a] + 0.5) / (weights[b] - weights[a] + 1);
  const reach = Math.max(6, Math.round(REACH * stretch));
  let best = -Infinity;
  let tip = Math.max(0, Math.round(expected));
  for (let i = 1; i < point.length - 1; i++) {
    const off = (i - expected) / stretch / doubt;
    const step = mean(i, Math.min(point.length, i + reach)) - mean(Math.max(0, i - reach), i) - 0.5 * off * off;
    if (step > best) [best, tip] = [step, i];
  }
  return { tip, clarity: Math.max(0, best) };
}

/**
 * Where the thick barrel begins behind the tip, i.e. where this share of its
 * usual width is reached; null when it does not stand out from the board.
 */
function barrelStart(
  body: Float32Array,
  point: Float32Array,
  tip: number,
  stretch: number,
  share: number,
): number | null {
  const usual = quantile(body.slice(tip, tip + Math.round(0.35 * stretch)), 0.6);
  const noise = quantile(body.slice(0, Math.max(5, tip)), 0.5);
  if (usual < Math.max(40, noise * 3)) return null;
  const run = Math.max(3, Math.round(0.04 * stretch));
  for (let i = tip; i < body.length - run; i++) {
    let sum = 0;
    // Next to a blurred point there is a change as well, but much less than on it.
    for (let j = i; j < i + run; j++) if (body[j] > point[j] * THICK) sum += Math.min(body[j], usual);
    if (sum > run * usual * share) return i;
  }
  return null;
}

interface Axis {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/**
 * What changed on the axis compared to next to it. Pixels are averaged before
 * they are judged, as the point is thin and grey; a shadow that is wider than
 * the point cancels out. `body` is the change where the barrel is and the point
 * is not.
 */
function pointProfile(view: BoardView, reference: BoardView, axis: Axis, from: number, length: number, sameCamera: boolean) {
  const { size } = view;
  /** Pixels that may or may not have changed. */
  let unclear = 0;
  /** Set when a pixel lies outside of what was compared. */
  let unknown = false;
  const at = (i: number, v: number, k: number): number => {
    const x = Math.round(axis.x + axis.dx * (from + i) - axis.dy * v);
    const y = Math.round(axis.y + axis.dy * (from + i) + axis.dx * v);
    if (!(x >= 2 && y >= 2 && x < size - 2 && y < size - 2)) return 0;
    const o = (y * size + x) * 4;
    if (!view.data[o + 3] || !reference.data[o + 3]) {
      unknown = true;
      return 0;
    }
    const value = view.data[o + k];
    if (sameCamera) return value - reference.data[o + k];
    // On wires and edges only values count that are not found around there.
    let low = 255;
    let high = 0;
    for (let r = o - size * 8; r <= o + size * 8; r += size * 4) {
      for (let c = r - 8; c <= r + 8; c += 4) {
        const near = reference.data[c + k];
        if (near < low) low = near;
        if (near > high) high = near;
      }
    }
    if (high - low < FLAT) return value - reference.data[o + k];
    if (value >= low && value <= high) unclear++;
    return value < low ? value - low : value > high ? value - high : 0;
  };
  const point = new Float32Array(length + 1);
  const body = new Float32Array(length + 1);
  const change = new Float32Array(length + 1);
  const left = new Float32Array(length + 1);
  const right = new Float32Array(length + 1);
  const weight = new Float32Array(length + 1).fill(1);
  for (let k = 0; k < 3; k++) {
    for (let i = 0; i <= length; i++) {
      unclear = 0;
      unknown = false;
      const centre = (at(i, -1, k) + at(i, 0, k) * 2 + at(i, 1, k)) / 4;
      weight[i] = unknown ? 0 : weight[i] - unclear * 0.1;
      const a = (at(i, -4, k) + at(i, -5, k) + at(i, -6, k)) / 3;
      const b = (at(i, 4, k) + at(i, 5, k) + at(i, 6, k)) / 3;
      // Next to another dart only one side shows the board.
      change[i] = centre - (Math.abs(a) < Math.abs(b) ? a : b);
    }
    for (let i = 0; i <= length; i++) {
      left[i] = at(i, -3, k);
      right[i] = at(i, 3, k);
    }
    for (let i = 0; i <= length; i++) {
      point[i] += Math.abs(smooth(change, i));
      body[i] += Math.min(Math.abs(smooth(left, i)), Math.abs(smooth(right, i)));
    }
  }
  return { point, body, weight };
}

function smooth(values: Float32Array, i: number): number {
  let sum = 0;
  let weight = 0;
  for (let j = Math.max(0, i - 2); j <= Math.min(values.length - 1, i + 2); j++) {
    const w = 3 - Math.abs(j - i);
    sum += values[j] * w;
    weight += w;
  }
  return sum / weight;
}

function quantile(values: Float32Array, q: number): number {
  return values.sort()[Math.floor(values.length * q)];
}
