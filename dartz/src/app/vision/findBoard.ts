import { RING } from "./board";
import { boardScale, fitAtBlur } from "./fitBoard";
import { sampleRgb, solve, type Pyramid } from "./image";
import type { Frame, Homography } from "./types";

type Matrix = number[];

const multiply = (a: Matrix, b: Matrix): Matrix =>
  Array.from({ length: 9 }, (_, i) => {
    const [r, c] = [Math.floor(i / 3) * 3, i % 3];
    return a[r] * b[c] + a[r + 1] * b[c + 3] + a[r + 2] * b[c + 6];
  });

/** Longer side of the picture the search runs on; colour in video has no finer detail anyway. */
const SEARCH_SIZE = 700;
const RED = 1;
const GREEN = 2;

/**
 * Marks strongly red and green pixels that stand out from their surroundings,
 * which removes plain red or green walls and the tint of warm light.
 */
function markColours({ data, width, height }: Frame): Uint8Array {
  const tint = new Int16Array(width * height);
  const sums = new Int32Array((width + 1) * (height + 1));
  for (let y = 0, i = 0, p = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++, i++, p += 4) {
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const max = r > g ? (r > b ? r : b) : g > b ? g : b;
      // A blue or yellow surface is neither red nor green, however far red and green are apart.
      const other = r > g ? b - g : b - r;
      const v = other > (max - Math.min(r, g)) * 0.7 ? 0 : (255 * (r - g)) / (max + 40);
      tint[i] = v;
      row += tint[i];
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row;
    }
  }
  const marks = new Uint8Array(width * height);
  const reach = 16;
  for (let y = 0, i = 0; y < height; y++) {
    const y0 = Math.max(0, y - reach);
    const y1 = Math.min(height, y + reach + 1);
    const top = y0 * (width + 1);
    const bottom = y1 * (width + 1);
    for (let x = 0; x < width; x++, i++) {
      const v = tint[i];
      if (v < 40 && v > -14) continue;
      const x0 = x > reach ? x - reach : 0;
      const x1 = x + reach + 1 < width ? x + reach + 1 : width;
      const mean = (sums[bottom + x1] - sums[bottom + x0] - sums[top + x1] + sums[top + x0]) / ((x1 - x0) * (y1 - y0));
      // In dark places noise alone makes a strong tint, hence also a minimum in absolute terms.
      const p = i * 4;
      const least = (9 * 255) / (Math.max(data[p], data[p + 1], data[p + 2]) + 40);
      if (v >= 40 && v > mean + Math.max(28, least)) marks[i] = RED;
      else if (v <= -14 && v < mean - Math.max(20, least)) marks[i] = GREEN;
    }
  }
  return marks;
}

interface Spot {
  x: number;
  y: number;
}

const RAYS = 72;
const DIRECTIONS = Array.from({ length: RAYS }, (_, k) => (k * 2 * Math.PI) / RAYS).map((a) => [Math.cos(a), Math.sin(a)]);

/** Where a thin coloured stretch on a ray ends, seen from the spot. */
interface End {
  at: number;
  colour: number;
}
/** Per ray, from the inside out. */
type Ends = End[][];

function castRay(marks: Uint8Array, width: number, height: number, from: Spot, ray: number, most: number): End[] {
  const [dx, dy] = DIRECTIONS[ray];
  const ends: End[] = [];
  let last = 0;
  let start = 0;
  for (let t = 0; ends.length < most; t++) {
    const x = Math.round(from.x + dx * t);
    const y = Math.round(from.y + dy * t);
    const inside = x >= 0 && y >= 0 && x < width && y < height;
    const mark = inside ? marks[y * width + x] : 0;
    if (mark !== last) {
      // A ring is no thicker than a twentieth of the radius, or a tenth when crossed at a slant.
      if (last && t > 10 && t - start > 1 && t - start < 3 + t * 0.12) ends.push({ at: t - 0.5, colour: last });
      last = mark;
      start = t;
    }
    if (!inside) break;
  }
  return ends;
}

function castRays(marks: Uint8Array, width: number, height: number, from: Spot): Ends {
  return DIRECTIONS.map((_, ray) => castRay(marks, width, height, from, ray, 40));
}

/**
 * Points that look like the middle of a board: on the way out, most rays cross
 * the treble and the double ring, which are of the same colour in a sector.
 */
function findSpots(marks: Uint8Array, width: number, height: number): Spot[] {
  const spots: (Spot & { score: number })[] = [];
  const spacing = 24;
  for (let y = spacing; y < height - spacing; y += spacing) {
    for (let x = spacing; x < width - spacing; x += spacing) {
      const seen = [0, 0, 0];
      for (let ray = 0; ray < RAYS; ray += 4) {
        // The bull may come first.
        const ends = castRay(marks, width, height, { x, y }, ray, 4);
        for (let i = 1; i < ends.length; i++) {
          const ratio = ends[i - 1].at / ends[i].at;
          if (ends[i].colour !== ends[i - 1].colour || ratio < 0.4 || ratio > 0.8) continue;
          seen[ends[i].colour]++;
          break;
        }
      }
      spots.push({ x, y, score: Math.min(seen[RED], seen[GREEN]) + (seen[RED] + seen[GREEN]) / 4 });
    }
  }
  spots.sort((a, b) => b.score - a.score);
  const best: typeof spots = [];
  for (const s of spots) {
    if (best.length === 4 || s.score < 3) break;
    if (best.every((o) => Math.hypot(o.x - s.x, o.y - s.y) > spacing * 2)) best.push(s);
  }
  return best;
}

/** Conic a x² + b xy + c y² + d x + e y = 1 around a point inside it. */
type Conic = Float64Array;

function radius(c: Conic, dx: number, dy: number): number {
  const a = c[0] * dx * dx + c[1] * dx * dy + c[2] * dy * dy;
  const b = c[3] * dx + c[4] * dy;
  const root = b * b + 4 * a;
  return a > 0 && root > 0 ? (Math.sqrt(root) - b) / (2 * a) : 0;
}


/** Fits a conic through points given as ray and distance. */
function fitConic(points: [ray: number, distance: number][]): Conic | null {
  const a = new Float64Array(25);
  const b = new Float64Array(5);
  // Distances around 1 keep the system well conditioned.
  const unit = points.reduce((s, [, t]) => s + t, 0) / points.length;
  for (const [ray, t] of points) {
    const x = (DIRECTIONS[ray][0] * t) / unit;
    const y = (DIRECTIONS[ray][1] * t) / unit;
    const row = [x * x, x * y, y * y, x, y];
    for (let r = 0; r < 5; r++) {
      b[r] += row[r];
      for (let c = 0; c < 5; c++) a[r * 5 + c] += row[r] * row[c];
    }
  }
  if (!solve(a, b, 5)) return null;
  if (4 * b[0] * b[2] - b[1] * b[1] <= 0.02 * b[0] * b[2] || b[0] <= 0) return null;
  return b.map((v, i) => v / (i < 3 ? unit * unit : unit));
}

/** How well the double ring fits on a conic, helped by the treble ring inside it. */
function countRays(conic: Conic, ends: Ends, inliers?: [number, number][]): number {
  const counts = [0, 0, 0];
  let trebles = 0;
  for (let k = 0; k < RAYS; k++) {
    const r = radius(conic, DIRECTIONS[k][0], DIRECTIONS[k][1]);
    if (r < 12) return 0;
    const tolerance = 1.2 + r * 0.008;
    let double = 0;
    let treble = 0;
    for (const end of ends[k]) {
      if (Math.abs(end.at - r) < tolerance) {
        double = end.colour;
        inliers?.push([k, end.at]);
      } else if (Math.abs(end.at - r * RING.trebleOuter) < r * 0.08) treble = 1;
    }
    counts[double]++;
    trebles += treble;
  }
  // Half of the ring is red and half is green; things in the background are mostly one of them.
  const [, red, green] = counts;
  return Math.min(red + green, 3 * Math.min(red, green)) + trebles / 2;
}

/** Small deterministic random numbers, so the same picture always gives the same result. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function findConics(ends: Ends): { conic: Conic; score: number }[] {
  const next = random(7);
  const best: { conic: Conic; score: number }[] = [];
  // Rays with a stretch of either colour, of red and of green.
  const rays = [0, RED, GREEN].map((colour) =>
    ends.flatMap((at, ray) => {
      const picks = colour ? at.filter((e) => e.colour === colour) : at;
      return picks.length ? [{ ray, picks }] : [];
    })
  );
  for (let i = 0; i < 700; i++) {
    // With a red wall behind the board the green parts show the ring better, and the other way round.
    const usable = rays[i % 3];
    if (usable.length < 10) continue;
    const from = next() * usable.length;
    // The ring is mostly at the same place on every ray. Counted from the outside when nothing is
    // around the board, from the inside (after the treble ring) in front of a busy wall.
    const inwards = i % 2 === 0;
    const usual = Math.floor(next() * 4);
    const points: [number, number][] = [];
    for (let k = 0; k < 5; k++) {
      const { ray, picks } = usable[Math.floor(from + ((k + next() * 0.8) * usable.length) / 5) % usable.length];
      const rank = Math.min(Math.max(usual + (next() < 0.75 ? 0 : next() < 0.5 ? 1 : -1), 0), picks.length - 1);
      points.push([ray, picks[inwards ? picks.length - 1 - rank : rank].at]);
    }
    const conic = fitConic(points);
    if (!conic) continue;
    const score = countRays(conic, ends);
    if (score < RAYS * 0.3 || (best.length >= 6 && score <= best[best.length - 1].score)) continue;
    const similar = best.findIndex((o) =>
      [0, 18, 36, 54].every((k) => {
        const r = radius(o.conic, DIRECTIONS[k][0], DIRECTIONS[k][1]);
        return Math.abs(r - radius(conic, DIRECTIONS[k][0], DIRECTIONS[k][1])) < r * 0.06;
      })
    );
    if (similar >= 0) {
      if (best[similar].score < score) best[similar] = { conic, score };
    } else best.push({ conic, score });
    best.sort((a, b) => b.score - a.score);
    best.length = Math.min(best.length, 6);
    // Both rings on nearly every ray: that is it.
    if (score > RAYS * 1.2) {
      best.length = 1;
      break;
    }
  }
  return best.map(({ conic }) => {
    for (let i = 0; i < 2; i++) {
      const inliers: [number, number][] = [];
      countRays(conic, ends, inliers);
      conic = (inliers.length > 7 && fitConic(inliers)) || conic;
    }
    return { conic, score: countRays(conic, ends) };
  });
}

/** Maps the unit circle on the conic around `spot`, its centre on the centre; the y axis points up. */
function ellipseMatrix(conic: Conic, spot: Spot): { matrix: Matrix; flat: number; angle: number } | null {
  const [a, b, c, d, e] = Array.from(conic);
  const det = 4 * a * c - b * b;
  const cx = (b * e - 2 * c * d) / det;
  const cy = (b * d - 2 * a * e) / det;
  const f = 1 + a * cx * cx + b * cx * cy + c * cy * cy;
  const mean = (a + c) / 2;
  const diff = Math.hypot((a - c) / 2, b / 2);
  // Direction of the longer axis.
  const angle = 0.5 * Math.atan2(-b, c - a);
  const long = Math.sqrt(f / (mean - diff));
  const short = Math.sqrt(f / (mean + diff));
  if (!(long < 1e5) || !(short > 8) || short / long < 0.3) return null;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  // A * diag(long, short) * Aᵀ keeps "up" up; board y points up, image y down.
  const xx = long * cos * cos + short * sin * sin;
  const xy = (long - short) * cos * sin;
  const yy = long * sin * sin + short * cos * cos;
  return { matrix: [xx, -xy, cx + spot.x, xy, -yy, cy + spot.y, 0, 0, 1], flat: short / long, angle };
}

/** Maps the unit circle on itself and its centre to (x, y): what perspective does to the bull. */
function shiftCentre(x: number, y: number): Matrix {
  const v = Math.hypot(x, y);
  if (v < 1e-6) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const g = 1 / Math.sqrt(1 - v * v);
  const [nx, ny] = [x / v, y / v];
  return [1 + (g - 1) * nx * nx, (g - 1) * nx * ny, g * x, (g - 1) * nx * ny, 1 + (g - 1) * ny * ny, g * y, g * x, g * y, g];
}

const SPOKES = 80;
/** Radii at which the 20 sectors are compared, and whether their colour or their brightness is looked at. */
const CIRCLES: [radius: number, colour: boolean][] = [
  [0.25, false], [0.38, false], [0.5, false], [(RING.trebleInner + RING.trebleOuter) / 2, true],
  [0.7, false], [0.8, false], [0.89, false], [(RING.doubleInner + 1) / 2, true],
];

/**
 * How clearly the 20 sectors alternate the way they do on a board (0..1), and
 * by which angle the board has to be turned for the black sectors to match.
 */
function sectorPattern(image: Frame, h: Matrix): { score: number; angle: number } {
  const rgb = new Float64Array(3);
  let re = 0;
  let im = 0;
  for (const [r, colour] of CIRCLES) {
    let [sum, square, cos, sin] = [0, 0, 0, 0];
    for (let k = 0; k < SPOKES; k++) {
      const a = ((k + 0.5) * 2 * Math.PI) / SPOKES;
      const [x, y] = [r * Math.sin(a), r * Math.cos(a)];
      const w = h[6] * x + h[7] * y + h[8];
      if (!sampleRgb(image, (h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w, rgb, 0)) continue;
      const v = colour ? (100 * (rgb[0] - rgb[1])) / (rgb[0] + rgb[1] + rgb[2] + 30) : -(rgb[0] + rgb[1] + rgb[2]) / 3;
      sum += v;
      square += v * v;
      cos += v * Math.cos(10 * a);
      sin += v * Math.sin(10 * a);
    }
    const spread = Math.sqrt(Math.max(0, square / SPOKES - (sum / SPOKES) ** 2)) + (colour ? 1 : 3);
    re += cos / SPOKES / spread;
    im += sin / SPOKES / spread;
  }
  // 0.65 is what an ideal board reaches.
  return { score: Math.hypot(re, im) / CIRCLES.length / 0.65, angle: Math.atan2(im, re) / 10 };
}

const turn = (angle: number): Matrix => {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return [c, s, 0, -s, c, 0, 0, 0, 1];
};

export interface Candidate {
  homography: Homography;
  score: number;
}

/** Rough positions of the board, the most convincing first. The turn is only right up to 36 degrees. */
export function findBoardCandidates(pyramid: Pyramid): Candidate[] {
  const image = pyramid.levelFor(Math.max(pyramid.frame.width, pyramid.frame.height), SEARCH_SIZE);
  const { width, height } = image;
  const marks = markColours(image);
  const smooth = pyramid.levelFor(Math.max(pyramid.frame.width, pyramid.frame.height), SEARCH_SIZE / 2);
  const candidates: Candidate[] = [];
  const spots = findSpots(marks, width, height);
  for (const spot of spots) {
    const conics = findConics(castRays(marks, width, height, spot));
    for (const { conic } of conics) {
      const ellipse = ellipseMatrix(conic, spot);
      if (!ellipse) continue;
      // To frame widths.
      const matrix = ellipse.matrix.map((v, i) => (i < 6 ? v / width : v));
      let best: Candidate | null = null;
      // Perspective moves the bull along the short axis of the ellipse, more so in a slanted view.
      const reach = 0.04 + 0.2 * Math.sqrt(1 - ellipse.flat ** 2);
      // The conic may be the treble ring as well.
      for (const size of [1, 1 / RING.trebleOuter]) {
        for (let s = -4; s <= 4; s++) {
          const shift = (s / 4) * reach * size;
          // The short axis in board coordinates (y up).
          const h = multiply(matrix, shiftCentre(-Math.sin(ellipse.angle) * shift, -Math.cos(ellipse.angle) * shift));
          const scaled = h.map((v, i) => (i % 3 === 2 ? v : v * size));
          const { score, angle } = sectorPattern(smooth, scaled);
          if (!best || score > best.score) {
            const turned = multiply(scaled, turn(angle));
            best = { homography: turned.map((v) => v / turned[8]) as Homography, score };
          }
        }
      }
      if (best) candidates.push(best);
    }
    // No need to look elsewhere once a board is that obvious.
    if (candidates.some((c) => c.score > 0.75)) break;
  }
  return candidates.sort((a, b) => b.score - a.score);
}

/** Of the positions, the one that matches the ideal board best after a coarse fit. */
export function coarseFit(pyramid: Pyramid, candidates: Candidate[]): Homography | null {
  let best: { homography: Homography; residual: number } | null = null;
  for (const { homography, score } of candidates.slice(0, 4)) {
    if (score < 0.2) break;
    const px = boardScale(homography, pyramid.frame.width);
    const fit = fitAtBlur(pyramid.levelFor(0.045 * px, 2.2), homography, 0.045, 8);
    if (!best || fit.residual < best.residual) best = fit;
    if (score > 0.7 && best.residual < 0.15) break;
  }
  return best?.homography ?? null;
}
