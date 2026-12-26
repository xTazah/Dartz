import { VIEW_EXTENT } from "./board";
import type { Difference } from "./compare";
import type { CameraPose } from "./pose";
import type { BoardPoint } from "./types";

/** Lengths along a dart from its tip, in board units (170 mm). */
const BARREL = 0.17;
const SHAFT = 0.45;
const FLIGHT = 0.64;
const END = 0.9;

/** Positions along the dart that are looked at, and how much they count. */
const SAMPLES: [at: number, weight: number][] = [
  [0.04, 0.6], [0.09, 0.6], [0.14, 0.7], [0.2, 1], [0.25, 1], [0.3, 1], [0.35, 1], [0.4, 1],
  [0.46, 0.8], [0.52, 0.8], [0.58, 0.6], [0.68, 1], [0.74, 1], [0.8, 0.8],
];
/** The order that rules out a place the quickest: barrel, flight, rest. */
const ORDER = [5, 12, 4, 6, 11, 3, 7, 13, 2, 8, 1, 9, 0, 10];
const FIRST_WIDE = 3;
const FIRST_FLIGHT = 11;
/** There should be nothing in front of the tip. */
const BEFORE: [at: number, weight: number][] = [[-0.035, 0.9], [-0.07, 0.9], [-0.11, 0.9]];
/** The point is so thin that it only fills part of a pixel. */
const POINT_GAIN = 2.2;
/** Reach of a flight around its middle. */
const LARGEST_FLIGHT = 0.17;
/** Score that a random place would reach. */
const BASE_SCORE = 0.4;
const LEAST_SIZE = 0.1;
/** Explanations that are compared for every dart. */
const RIVALS = 8;
const LAST = SAMPLES.length - 1;
/** What cannot be seen counts as about half there. */
const UNSEEN = 0.4;
/** A dart in the number ring is still a dart. */
const MAX_RADIUS = 1.24;
const WEIGHTS = SAMPLES.reduce((sum, [, w]) => sum + w, 0);
/** Darts lean up to about 20 degrees, mostly with the tail up. */
const MAX_TILT = 0.38;
const TILT_STEP = 0.055;
const MAX_STEPS = Math.floor(MAX_TILT / TILT_STEP);
/** Score that a dart may lose while only every other tilt is tried. */
const COARSE_LOSS = 0.12;
/** Share of a dart that has to be visible. */
const MIN_SCORE = 0.54;

export interface Streak {
  tip: BoardPoint;
  /** Direction of the dart: sideways and upwards movement per distance from the board. */
  tilt: BoardPoint;
  /** Share of the dart that was seen, 0..1. */
  score: number;
  /** How much of the picture it explains; a piece of a flight may look like a small dart, but explains less. */
  gain: number;
}

/** Where a point at distance `s` from the tip of a dart shows up in the straight view. */
export function alongDart({ tip, tilt }: Pick<Streak, "tip" | "tilt">, s: number, pose: CameraPose): BoardPoint {
  const z = s / Math.hypot(1, tilt.x, tilt.y);
  const k = pose.height / (pose.height - z);
  return {
    x: pose.foot.x + (tip.x + z * tilt.x - pose.foot.x) * k,
    y: pose.foot.y + (tip.y + z * tilt.y - pose.foot.y) * k,
  };
}

/** Evidence for darts at half the resolution of the view. */
export interface Evidence {
  size: number;
  /** 0..1 */
  value: Float32Array;
}

export function gatherEvidence({ size, region, strength, shade }: Difference): Evidence {
  const half = size >> 1;
  // Typical noise on the board, so that a grainy picture needs a clearer difference.
  let sum = 0;
  let count = 1;
  for (let y = region.top; y < region.bottom; y += 3) {
    for (let x = region.left + (y % 5); x < region.right; x += 5) {
      // More than that is not noise.
      if (strength[y * size + x] > 40) continue;
      sum += strength[y * size + x];
      count++;
    }
  }
  const full = 28 + 6 * (sum / count);
  const raw = new Float32Array(half * half);
  const [left, top] = [region.left >> 1, region.top >> 1];
  const [right, bottom] = [Math.min(half, (region.right + 1) >> 1), Math.min(half, (region.bottom + 1) >> 1)];
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const i = (y * size + x) * 2;
      let v = 0;
      for (let j = i; j <= i + size; j += size) {
        v += Math.min(strength[j] / full, 1) * (shade[j] ? 0.35 : 1) + Math.min(strength[j + 1] / full, 1) * (shade[j + 1] ? 0.35 : 1);
      }
      raw[y * half + x] = v / 4;
    }
  }
  // Single pixels are noise.
  const value = new Float32Array(half * half);
  for (let y = Math.max(1, top); y < Math.min(half - 1, bottom); y++) {
    for (let x = Math.max(1, left); x < Math.min(half - 1, right); x++) {
      const i = y * half + x;
      const cross = raw[i - 1] + raw[i + 1] + raw[i - half] + raw[i + half];
      const corners = raw[i - half - 1] + raw[i - half + 1] + raw[i + half - 1] + raw[i + half + 1];
      value[i] = Math.min(1, (raw[i] * 4 + cross * 2 + corners) / 10);
    }
  }
  return { size: half, value };
}

/** Finds the darts one after the other, the clearest first. */
export function findStreaks(evidence: Evidence, pose: CameraPose, most: number): Streak[] {
  const search = new Search(evidence, pose);
  const streaks: Streak[] = [];
  let open = search.candidates();
  while (streaks.length < most) {
    // Clearly different explanations of what is there, each at its best.
    const rivals: Streak[] = [];
    open.sort((a, b) => b.gain - a.gain);
    for (const c of open) {
      if (rivals.length === RIVALS || (rivals.length && c.gain < rivals[0].gain * 0.3)) break;
      if (rivals.some((r) => apart(r, c) < 0.04)) continue;
      const now = search.best(c.tip);
      if (now) rivals.push(now);
      // Often it touched a dart that has been taken out.
      else c.gain = 0;
    }
    // A flight on its own may look like a short dart, but leaves the rest of the dart unexplained.
    let best: Streak | null = null;
    let most = 0;
    for (const r of rivals) {
      const worth = r.gain * Math.sqrt(search.explained(r));
      if (worth > most) [best, most] = [r, worth];
    }
    if (!best) break;
    const found = best;
    streaks.push(found);
    search.take(found);
    open = open.filter((c) => c.gain > 0 && apart(c, found) > 0.025);
  }
  return streaks;
}

const apart = (a: Streak, b: Streak) => Math.hypot(a.tip.x - b.tip.x, a.tip.y - b.tip.y);

const TILTS: { tilt: BoardPoint; coarse: boolean }[] = [];
for (let i = -MAX_STEPS; i <= MAX_STEPS; i++) {
  for (let j = -MAX_STEPS; j <= MAX_STEPS; j++) {
    const tilt = { x: i * TILT_STEP, y: j * TILT_STEP };
    if (Math.hypot(tilt.x, tilt.y) <= MAX_TILT) TILTS.push({ tilt, coarse: i % 2 === 0 && j % 2 === 0 });
  }
}

/** Divides every value by the mean around it. */
function isolate(value: Float32Array, size: number): Float32Array {
  const reach = 8;
  const sums = new Float64Array((size + 1) * (size + 1));
  for (let y = 0; y < size; y++) {
    let row = 0;
    for (let x = 0; x < size; x++) {
      row += value[y * size + x];
      sums[(y + 1) * (size + 1) + x + 1] = sums[y * (size + 1) + x + 1] + row;
    }
  }
  return value.map((v, i) => {
    // Faint traces are noise.
    if (v < 0.15) return 0;
    const x = i % size;
    const y = (i - x) / size;
    const [left, right] = [Math.max(0, x - reach), Math.min(size, x + reach + 1)];
    const [top, bottom] = [Math.max(0, y - reach) * (size + 1), Math.min(size, y + reach + 1) * (size + 1)];
    const sum = sums[bottom + right] - sums[bottom + left] - sums[top + right] + sums[top + left];
    return v / (0.1 + sum / (2 * reach + 1) ** 2);
  });
}

/** All that is needed to try a tilt. A sample lies at tip * grow + (x, y), in pixels. */
interface Plan {
  tilt: BoardPoint;
  grow: Float64Array;
  x: Float64Array;
  y: Float64Array;
  prior: number;
}
/** Everything that is sampled: along the dart first, then in front of it. */
const PLACES = [...SAMPLES, ...BEFORE];

class Search {
  private scale: number;
  private size: number;
  private value: Float32Array;
  /** Evidence relative to how much there is around it: the point and shaft say more than one spot of a flight. */
  private weight: Float32Array;
  /** Pixels of a dart that was found already say nothing about others. */
  private taken: Uint8Array;
  private fine: Plan[];
  private coarse: Plan[];

  constructor(
    { size, value }: Evidence,
    private pose: CameraPose
  ) {
    this.size = size;
    this.value = value;
    this.weight = isolate(value, size);
    this.scale = size / (2 * VIEW_EXTENT);
    this.taken = new Uint8Array(size * size);
    this.fine = TILTS.map(({ tilt }) => this.plan(tilt));
    this.coarse = this.fine.filter((_, i) => TILTS[i].coarse);
  }

  private plan(tilt: BoardPoint): Plan {
    const zero = PLACES.map(([s]) => alongDart({ tip: { x: 0, y: 0 }, tilt }, s, this.pose));
    const one = PLACES.map(([s]) => alongDart({ tip: { x: 1, y: 0 }, tilt }, s, this.pose));
    return {
      tilt,
      grow: Float64Array.from(zero, (p, i) => one[i].x - p.x),
      x: Float64Array.from(zero, (p) => p.x * this.scale + this.size / 2),
      y: Float64Array.from(zero, (p) => this.size / 2 - p.y * this.scale),
      // Upright darts and those with the tail a little up are the most common.
      prior: (tilt.x ** 2 + (tilt.y - 0.1) ** 2),
    };
  }

  /** Every point that may be a tip, with the roughly best dart. */
  candidates(): Streak[] {
    const { size, value } = this;
    const found: Streak[] = [];
    for (let py = 1; py < size - 1; py += 2) {
      for (let px = 1; px < size - 1; px += 2) {
        const i = py * size + px;
        if (Math.max(value[i], value[i + 1], value[i + size], value[i + size + 1]) < 0.2) continue;
        const tip = { x: (px + 1 - size / 2) / this.scale, y: (size / 2 - py - 1) / this.scale };
        if (Math.hypot(tip.x, tip.y) > MAX_RADIUS) continue;
        const streak = this.evaluate(tip, this.coarse, MIN_SCORE - COARSE_LOSS);
        if (streak) found.push(streak);
      }
    }
    return found;
  }

  /** The most convincing dart with this tip. */
  best(tip: BoardPoint): Streak | null {
    return this.evaluate(tip, this.fine, MIN_SCORE);
  }

  private evaluate(tip: BoardPoint, plans: Plan[], minScore: number): Streak | null {
    const { scale } = this;
    const tx = tip.x * scale;
    const ty = -tip.y * scale;
    let best: Streak | null = null;
    for (const { tilt, grow, x, y, prior } of plans) {
      const spread = Math.hypot(x[LAST] - x[0] + tx * (grow[LAST] - grow[0]), y[LAST] - y[0] + ty * (grow[LAST] - grow[0]));
      const size = LEAST_SIZE + spread / scale;
      const least = (best ? Math.max(minScore, BASE_SCORE + best.gain / size) : minScore) + prior;
      let sum = 0;
      let hidden = 0;
      let left = WEIGHTS;
      for (const k of ORDER) {
        const weight = SAMPLES[k][1];
        const cx = x[k] + tx * grow[k];
        const cy = y[k] + ty * grow[k];
        const v = this.look(cx, cy);
        left -= weight;
        if (v < 0) hidden += weight;
        else if (v > 0.03 || k >= FIRST_FLIGHT) {
          // Direction across the dart in the picture.
          const o = k < FIRST_FLIGHT ? FIRST_FLIGHT : FIRST_WIDE;
          const dx = x[o] + tx * grow[o] - cx;
          const dy = y[o] + ty * grow[o] - cy;
          const far = Math.sqrt(dx * dx + dy * dy) + 1e-6;
          const n = ((k < FIRST_FLIGHT ? 0.05 : 0.055) * scale) / far;
          const a = Math.max(0, this.look(cx - dy * n, cy + dx * n));
          const b = Math.max(0, this.look(cx + dy * n, cy - dx * n));
          if (k >= FIRST_FLIGHT) sum += (0.4 * v + 0.6 * Math.max(a, b)) * weight;
          else {
            sum += (k < FIRST_WIDE ? Math.min(1, v * POINT_GAIN) : v) * weight;
            // Everything before the flights is slim, unless they hide it in a view from the front.
            if (far > 0.13 * scale) sum -= (0.65 * Math.min(a, b) + 0.35 * Math.max(a, b)) * weight;
          }
        }
        if (sum + hidden * UNSEEN + left < least * WEIGHTS) break;
      }
      if (left > 1e-6 || hidden > WEIGHTS * 0.6) continue;
      for (let k = SAMPLES.length; k < PLACES.length; k++) {
        sum -= Math.min(1, POINT_GAIN * Math.max(0, this.look(x[k] + tx * grow[k], y[k] + ty * grow[k]))) * PLACES[k][1];
      }
      const score = (sum + hidden * UNSEEN) / WEIGHTS - prior;
      if (score > least - prior) best = { tip, tilt, score, gain: (score - BASE_SCORE) * size };
    }
    return best;
  }

  /** Evidence at a pixel, -1 where nothing can be said. */
  private look(x: number, y: number): number {
    const { size } = this;
    if (!(x >= 0 && y >= 0 && x < size && y < size)) return -1;
    const i = (y | 0) * size + (x | 0);
    return this.taken[i] ? -1 : this.value[i];
  }

  take(streak: Streak): void {
    // Generously, so that no rest of a flight is taken for another dart.
    this.forEachPixel(streak, 0.135, (i) => (this.taken[i] = 1));
    // Large flights reach further still: whatever is solidly connected belongs to them.
    const { size } = this;
    const flight = alongDart(streak, (FLIGHT + END) / 2, this.pose);
    const cx = flight.x * this.scale + size / 2;
    const cy = size / 2 - flight.y * this.scale;
    const open: number[] = [];
    this.forEachPixel(streak, 0.135, (i) => open.push(i));
    while (open.length) {
      const i = open.pop()!;
      for (const j of [i - 1, i + 1, i - size, i + size]) {
        if (this.taken[j] || !(this.value[j] > 0.5)) continue;
        if (Math.hypot((j % size) - cx, Math.floor(j / size) - cy) > LARGEST_FLIGHT * this.scale) continue;
        this.taken[j] = 1;
        open.push(j);
      }
    }
  }

  /** Evidence on all pixels of a dart, with thin lines counting more than their area. */
  explained(streak: Streak): number {
    const seen = new Set<number>();
    let sum = 0;
    this.forEachPixel(streak, 0.08, (i) => {
      if (this.taken[i] || seen.has(i)) return;
      seen.add(i);
      sum += this.weight[i];
    });
    return sum;
  }

  /** Visits what a dart covers, some pixels several times. */
  private forEachPixel(streak: Streak, flight: number, visit: (i: number) => void): void {
    const { size } = this;
    for (let s = 0; s <= END + 0.05; s += 0.012) {
      const at = alongDart(streak, s, this.pose);
      const reach = Math.ceil((s < BARREL ? 0.012 : s < SHAFT ? 0.026 : s < FLIGHT ? 0.02 : flight) * this.scale);
      const cx = Math.round(at.x * this.scale + size / 2);
      const cy = Math.round(size / 2 - at.y * this.scale);
      for (let y = Math.max(0, cy - reach); y <= Math.min(size - 1, cy + reach); y++) {
        for (let x = Math.max(0, cx - reach); x <= Math.min(size - 1, cx + reach); x++) {
          if (Math.hypot(x - cx, y - cy) <= reach) visit(y * size + x);
        }
      }
    }
  }
}
