import { RING } from "./board";
import { PAINT } from "./boardModel";
import { boardScale, paletteColour, type Fit } from "./fitBoard";
import { sampleRgb, type Pyramid } from "./image";
import { cameraPose } from "./pose";
import type { BoardQuality, Homography } from "./types";

interface Edge {
  x: number;
  y: number;
  /** Direction across the edge, unit length. */
  nx: number;
  ny: number;
  /** Paint on the side the direction comes from and on the side it goes to. */
  from: number;
  to: number;
}

const EDGES: Edge[] = [];
for (let s = 0; s < 20; s++) {
  const black = s % 2 === 0;
  const [single, ring] = black ? [PAINT.dark, PAINT.red] : [PAINT.light, PAINT.green];
  for (const offset of [-0.25, 0.25]) {
    const a = ((s + offset) * Math.PI) / 10;
    const [nx, ny] = [Math.sin(a), Math.cos(a)];
    const at = (r: number, from: number, to: number) => EDGES.push({ x: r * nx, y: r * ny, nx, ny, from, to });
    at(RING.trebleInner, single, ring);
    at(RING.trebleOuter, ring, single);
    at(RING.doubleInner, single, ring);
    at(RING.doubleOuter, ring, PAINT.surround);
  }
  const a = ((s + 0.5) * Math.PI) / 10;
  const other = black ? PAINT.light : PAINT.dark;
  for (const r of [0.3, 0.5, 0.75, 0.88]) {
    EDGES.push({ x: r * Math.sin(a), y: r * Math.cos(a), nx: Math.cos(a), ny: -Math.sin(a), from: single, to: other });
  }
}

/** Profiles are read this far to both sides of an edge, in board units. */
const REACH = 0.04;
const STEPS = 17;
/** An edge that is off by more than this (2.5 mm) cannot be scored with. */
const TOLERANCE = 0.015;

export interface EdgeCheck {
  /** Share of the edges of the ideal board that are really there. */
  agreement: number;
  /** Width of a typical edge in pixels of the frame. */
  edgeWidth: number;
}

/** Looks up every edge of the ideal board in the picture. */
export function checkEdges(pyramid: Pyramid, { homography: h, palette }: Fit): EdgeCheck {
  const image = pyramid.frame;
  const profile = new Float64Array(STEPS);
  const rgb = new Float64Array(3);
  const px = boardScale(h, image.width);
  const widths: number[] = [];
  let seen = 0;
  let agreeing = 0;
  for (const e of EDGES) {
    const step = [0, 1, 2].map((k) => paletteColour(palette, e.to, e.x, e.y, k) - paletteColour(palette, e.from, e.x, e.y, k));
    const length = Math.hypot(...step);
    let visible = true;
    for (let i = 0; i < STEPS && visible; i++) {
      const d = ((i * 2) / (STEPS - 1) - 1) * REACH;
      profile[i] = 0;
      for (const side of [-0.02, 0, 0.02]) {
        const x = e.x + e.nx * d - e.ny * side;
        const y = e.y + e.ny * d + e.nx * side;
        const w = h[6] * x + h[7] * y + h[8];
        visible = visible && sampleRgb(image, (h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w, rgb, 0);
        for (let k = 0; k < 3; k++) profile[i] += (rgb[k] * step[k]) / (length + 1) / 3;
      }
    }
    if (!visible) continue;
    seen++;
    if (length < 12) continue;
    // Best place for a step of this polarity: largest difference between the means of both sides.
    const wide = 4;
    let best = 0;
    let where = 0;
    for (let i = wide; i <= STEPS - wide; i++) {
      let d = 0;
      for (let j = 0; j < wide; j++) d += profile[i + j] - profile[i - 1 - j];
      if (d / wide > best) [best, where] = [d / wide, ((i - 0.5) * 2 * REACH) / (STEPS - 1) - REACH];
    }
    if (best < length * 0.4 || Math.abs(where) > TOLERANCE) continue;
    agreeing++;
    // The black surround and the number ring make the outermost edge less clear.
    if (e.to === PAINT.surround) continue;
    let steepest = 0;
    for (let i = 1; i < STEPS; i++) steepest = Math.max(steepest, profile[i] - profile[i - 1]);
    widths.push((best / steepest) * ((2 * REACH) / (STEPS - 1)) * px);
  }
  widths.sort((a, b) => a - b);
  return { agreement: seen ? agreeing / EDGES.length : 0, edgeWidth: widths.length ? widths[widths.length >> 2] : 99 };
}

const project = (h: Homography, x: number, y: number) => {
  const w = h[6] * x + h[7] * y + h[8];
  return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w };
};

export function boardQuality(pyramid: Pyramid, h: Homography, edgeWidth: number): BoardQuality {
  const { width, height } = pyramid.frame;
  const aspect = height / width;
  const outline = Array.from({ length: 40 }, (_, k) => {
    const a = (k * Math.PI) / 20;
    return project(h, Math.sin(a), Math.cos(a));
  });
  let diameter = 0;
  for (let k = 0; k < 20; k++) {
    diameter = Math.max(diameter, Math.hypot(outline[k].x - outline[k + 20].x, outline[k].y - outline[k + 20].y));
  }
  const px = boardScale(h, width);
  const image = pyramid.levelFor(px * 0.02, 1);
  const rgb = new Float64Array(3);
  let [count, sum, blown] = [0, 0, 0];
  for (let y = -1; y <= 1; y += 0.04) {
    for (let x = -1; x <= 1; x += 0.04) {
      if (x * x + y * y > 1) continue;
      const p = project(h, x, y);
      if (!sampleRgb(image, p.x, p.y, rgb, 0)) continue;
      count++;
      sum += 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
      if (Math.min(rgb[0], rgb[1], rgb[2]) > 247) blown++;
    }
  }
  return {
    size: diameter / Math.min(1, aspect),
    viewAngle: cameraPose(h, aspect).viewAngle,
    inFrame: outline.every((p) => p.x > 0 && p.x < 1 && p.y > 0 && p.y < aspect),
    // An edge as wide as a ring (0.05) makes the rings run into each other.
    sharpness: Math.min(1, Math.max(0, 1.15 - Math.max(edgeWidth / 9, edgeWidth / px / 0.05))),
    brightness: count ? sum / count / 255 : 0,
    glare: count ? blown / count : 0,
  };
}
