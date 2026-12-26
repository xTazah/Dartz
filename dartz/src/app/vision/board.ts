import { DARTBOARD_NUMBERS, DARTBOARD_RADIUS } from "@/app/utils/dartboardSegments";
import type { DartCoordinates } from "@/app/utils/dartCoordinates";
import type { BoardPoint, Hit } from "./types";

/** Ring radii of a regulation board, relative to the outer edge of the double ring (170 mm). */
export const RING = {
  innerBull: 6.35 / 170,
  outerBull: 15.9 / 170,
  trebleInner: 99 / 170,
  trebleOuter: 107 / 170,
  doubleInner: 162 / 170,
  doubleOuter: 1,
} as const;

/** A BoardView reaches this far from the centre, so darts leaning over the edge stay visible. */
export const VIEW_EXTENT = 1.3;
/** Pixels per side of a BoardView. */
export const VIEW_SIZE = 640;
/** Smallest BoardDetection.confidence that counts as a found board. */
export const BOARD_LOCK_CONFIDENCE = 0.6;

const SECTOR = Math.PI / 10;

export function hitAt({ x, y }: BoardPoint): Hit {
  const r = Math.hypot(x, y);
  if (r <= RING.innerBull) return { score: 25, multiplier: 2 };
  if (r <= RING.outerBull) return { score: 25, multiplier: 1 };
  if (r > RING.doubleOuter) return { score: 0, multiplier: 1 };
  // Clockwise from the top, where the 20 is.
  const index = Math.round(Math.atan2(x, y) / SECTOR);
  const score = DARTBOARD_NUMBERS[(index + 20) % 20];
  if (r >= RING.doubleInner) return { score, multiplier: 2 };
  if (r >= RING.trebleInner && r <= RING.trebleOuter) return { score, multiplier: 3 };
  return { score, multiplier: 1 };
}

/** The middle of a segment; for singles the wider part outside the treble ring. */
export function segmentCentre({ score, multiplier }: Hit): BoardPoint {
  if (score === 25) return { x: 0, y: multiplier === 2 ? 0 : (RING.innerBull + RING.outerBull) / 2 };
  const angle = DARTBOARD_NUMBERS.indexOf(score) * SECTOR;
  const r =
    score === 0
      ? 1.12
      : multiplier === 3
      ? (RING.trebleInner + RING.trebleOuter) / 2
      : multiplier === 2
      ? (RING.doubleInner + RING.doubleOuter) / 2
      : (RING.trebleOuter + RING.doubleInner) / 2;
  return { x: r * Math.sin(angle), y: r * Math.cos(angle) };
}

// The rings on the texture of the 3D board are not quite where a real board has them.
const RADIUS_MAP: [real: number, drawn: number][] = [
  [0, 0],
  [RING.innerBull, DARTBOARD_RADIUS.doubleBullOuter],
  [RING.outerBull, DARTBOARD_RADIUS.bullOuter],
  [RING.trebleInner, DARTBOARD_RADIUS.tripleInner],
  [RING.trebleOuter, DARTBOARD_RADIUS.tripleOuter],
  [RING.doubleInner, DARTBOARD_RADIUS.doubleInner],
  [RING.doubleOuter, DARTBOARD_RADIUS.doubleOuter],
  [VIEW_EXTENT, 0.78],
];

// Same as <group position={[-0.01, 0.08, 0]} scale={1.10}> and boardRadius in InteractiveDartboard.tsx.
const BOARD_RADIUS = 2 * 1.1;
const OFFSET = { x: -0.01, y: 0.08 };

/** Where to draw a dart on the 3D board so it lands in the same spot of the same segment. */
export function toDartCoordinates(point: BoardPoint): DartCoordinates {
  const r = Math.min(Math.hypot(point.x, point.y), VIEW_EXTENT);
  const i = Math.max(1, RADIUS_MAP.findIndex(([real]) => r <= real));
  const [r0, d0] = RADIUS_MAP[i - 1];
  const [r1, d1] = RADIUS_MAP[i];
  const drawn = d0 + ((r - r0) / (r1 - r0)) * (d1 - d0);
  const angle = Math.atan2(point.y, point.x);
  return {
    x: drawn * Math.cos(angle) * BOARD_RADIUS + OFFSET.x,
    y: drawn * Math.sin(angle) * BOARD_RADIUS + OFFSET.y,
    z: 0,
  };
}
