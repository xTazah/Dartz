import { hitAt, RING } from "./board";
import type { BoardPoint, Frame, Homography } from "./types";

/** Draws simple pictures of a dartboard for the tests. */

type Vector = [number, number, number];
type Colour = [number, number, number];

export interface Camera {
  homography: Homography;
  /** Frame position of a point z in front of the board, and how large things are there; in frame widths. */
  project: (x: number, y: number, z: number) => { x: number; y: number; scale: number };
}

export interface SyntheticDart {
  tip: BoardPoint;
  /** Sideways and upwards movement of the tail per distance from the board. */
  tilt?: BoardPoint;
  flight?: Colour;
}

export interface Picture {
  width?: number;
  height?: number;
  camera?: Camera;
  darts?: SyntheticDart[];
  /** Brightness of red, green and blue. */
  light?: Colour;
  noise?: number;
  seed?: number;
  wall?: Colour;
  /** Covers everything left of this share of the frame, like an arm. */
  coveredTo?: number;
}

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vector): Vector => {
  const n = Math.sqrt(dot(a, a));
  return [a[0] / n, a[1] / n, a[2] / n];
};

/** `angle` from the front and `azimuth` clockwise from above the board, in degrees; `distance` in board radii. */
export function cameraAt(
  angle: number,
  azimuth: number,
  { distance = 5.5, roll = 0, focal = 0.85, aspect = 0.75, aim = { x: 0, y: 0 } } = {},
): Camera {
  const [a, z, r] = [angle, azimuth, roll].map((d) => (d * Math.PI) / 180);
  const eye: Vector = [distance * Math.sin(a) * Math.sin(z), distance * Math.sin(a) * Math.cos(z), distance * Math.cos(a)];
  const forward = unit([aim.x - eye[0], aim.y - eye[1], -eye[2]]);
  const level = unit(cross(forward, [0, 1, 0]));
  const upright = cross(forward, level);
  const right = level.map((v, i) => v * Math.cos(r) + upright[i] * Math.sin(r)) as Vector;
  const down = cross(forward, right);
  // The columns of the matrix belong to x, y, z and 1.
  const row = (axis: Vector, centre: number): number[] => {
    const m = axis.map((v, i) => focal * v + centre * forward[i]) as Vector;
    return [...m, -dot(m, eye)];
  };
  const [u, v, w] = [row(right, 0.5), row(down, aspect / 2), [...forward, -dot(forward, eye)]];
  return {
    homography: [u[0], u[1], u[3], v[0], v[1], v[3], w[0], w[1], w[3]].map((n) => n / w[3]) as Homography,
    project: (x, y, height) => {
      const at = (m: number[]) => m[0] * x + m[1] * y + m[2] * height + m[3];
      return { x: at(u) / at(w), y: at(v) / at(w), scale: focal / at(w) };
    },
  };
}

function boardColour(x: number, y: number, wall: Colour): Colour {
  const r = Math.hypot(x, y);
  if (r > 225 / 170) return wall;
  if (r > RING.doubleOuter) {
    // Every number has its own brightness, so that they can be told apart.
    const number = hitAt({ x: x / (2 * r), y: y / (2 * r) }).score;
    const printed = Math.abs(r - 1.18) < 0.05 && Math.cos(20 * Math.atan2(x, y)) > 0.95 - 0.09 * number;
    const grey = printed ? 60 + 9 * number : 23;
    return [grey, grey, grey];
  }
  if (r < RING.innerBull) return [175, 25, 35];
  if (r < RING.outerBull) return [20, 115, 65];
  const black = Math.cos(10 * Math.atan2(x, y)) > 0;
  const ring = r > RING.doubleInner || (r > RING.trebleInner && r < RING.trebleOuter);
  if (ring) return black ? [175, 25, 35] : [20, 115, 65];
  return black ? [28, 26, 25] : [225, 205, 165];
}

const DEFAULT_CAMERA = cameraAt(35, 60);
/** Radius and colour of a dart by the distance from its tip. */
const PARTS: [to: number, radius: number, colour: Colour | null][] = [
  [0.15, 1.15 / 170, [150, 150, 155]],
  [0.42, 3.3 / 170, [70, 70, 75]],
  [0.62, 2.4 / 170, [40, 40, 45]],
  [0.86, 17 / 170, null],
];
/** Movement of a shadow over the board per distance from it. */
const SHADOW = { x: 0.35, y: -0.6 };

export function drawBoard({
  width = 640,
  height = 480,
  camera = DEFAULT_CAMERA,
  darts = [],
  light = [1, 1, 1],
  noise = 3,
  seed = 1,
  wall = [150, 140, 125],
  coveredTo = 0,
}: Picture = {}): Frame {
  const pixels = new Float32Array(width * height * 3);
  const h = camera.homography;
  // Position on the board from the inverse of the homography, up to scale.
  const inverse = [
    h[4] * h[8] - h[5] * h[7], h[2] * h[7] - h[1] * h[8], h[1] * h[5] - h[2] * h[4],
    h[5] * h[6] - h[3] * h[8], h[0] * h[8] - h[2] * h[6], h[2] * h[3] - h[0] * h[5],
    h[3] * h[7] - h[4] * h[6], h[1] * h[6] - h[0] * h[7], h[0] * h[4] - h[1] * h[3],
  ];
  for (let i = 0; i < width * height; i++) {
    for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const x = ((i % width) + ox) / width;
      const y = (Math.floor(i / width) + oy) / width;
      const w = inverse[6] * x + inverse[7] * y + inverse[8];
      const colour = boardColour((inverse[0] * x + inverse[1] * y + inverse[2]) / w, (inverse[3] * x + inverse[4] * y + inverse[5]) / w, wall);
      for (let k = 0; k < 3; k++) pixels[i * 3 + k] += colour[k] / 4;
    }
  }

  /** Covers a disc and gives every pixel its share. */
  const disc = (cx: number, cy: number, radius: number, paint: (i: number, share: number) => void) => {
    for (let y = Math.max(0, Math.floor(cy - radius - 1)); y <= Math.min(height - 1, cy + radius + 1); y++) {
      for (let x = Math.max(0, Math.floor(cx - radius - 1)); x <= Math.min(width - 1, cx + radius + 1); x++) {
        const share = Math.min(1, radius + 0.5 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy));
        if (share > 0) paint(y * width + x, share);
      }
    }
  };
  const along = (dart: SyntheticDart, visit: (s: number, radius: number, colour: Colour) => void) => {
    let s = 0;
    for (const [to, radius, colour] of PARTS) for (; s < to; s += 0.004) visit(s, radius, colour ?? dart.flight ?? [200, 60, 30]);
  };
  for (const dart of darts) {
    const tilt = dart.tilt ?? { x: 0.05, y: 0.12 };
    const shade = new Float32Array(width * height);
    along(dart, (s, radius) => {
      const p = camera.project(dart.tip.x + s * (tilt.x + SHADOW.x), dart.tip.y + s * (tilt.y + SHADOW.y), 0);
      disc(p.x * width, p.y * width, radius * p.scale * width, (i, share) => (shade[i] = Math.max(shade[i], share)));
    });
    shade.forEach((share, i) => {
      for (let k = 0; k < 3; k++) pixels[i * 3 + k] *= 1 - 0.45 * share;
    });
  }
  for (const dart of darts) {
    const tilt = dart.tilt ?? { x: 0.05, y: 0.12 };
    along(dart, (s, radius, colour) => {
      const p = camera.project(dart.tip.x + s * tilt.x, dart.tip.y + s * tilt.y, s);
      disc(p.x * width, p.y * width, radius * p.scale * width, (i, share) => {
        for (let k = 0; k < 3; k++) pixels[i * 3 + k] += (colour[k] - pixels[i * 3 + k]) * share;
      });
    });
  }

  let state = seed;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const covered = i % width < coveredTo * width;
    for (let k = 0; k < 3; k++) {
      const value = covered ? [190, 140, 115][k] : pixels[i * 3 + k];
      data[i * 4 + k] = value * light[k] + (random() + random() + random() - 1.5) * 2 * noise;
    }
    data[i * 4 + 3] = 255;
  }
  return { data, width, height };
}
