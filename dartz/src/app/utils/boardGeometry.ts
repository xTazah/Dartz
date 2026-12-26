import { DARTBOARD_NUMBERS, DARTBOARD_RADIUS, DARTBOARD_SEGMENTS, DartboardSegment } from "./dartboardSegments";
import { segmentKey } from "./heatmap";

/** Flat drawing of the board for SVG: centre 0/0, outer edge BOARD_SIZE. */
export const BOARD_SIZE = 100;
export const NUMBER_RADIUS = 111;

// Bulls, trebles and doubles are drawn wider than real so they can be seen and tapped.
const DRAWN_RADIUS = new Map<number, number>([
  [0, 0],
  [DARTBOARD_RADIUS.doubleBullOuter, 8],
  [DARTBOARD_RADIUS.bullOuter, 18],
  [DARTBOARD_RADIUS.tripleInner, 53],
  [DARTBOARD_RADIUS.tripleOuter, 66],
  [DARTBOARD_RADIUS.doubleInner, 87],
  [DARTBOARD_RADIUS.doubleOuter, BOARD_SIZE],
]);

const round = (n: number) => Math.round(n * 100) / 100 || 0;

/** The segment angles have y pointing up, SVG has it pointing down. */
export function polarPoint(radius: number, angle: number): { x: number; y: number } {
  return { x: round(radius * Math.cos(angle)), y: round(-radius * Math.sin(angle)) };
}

const radiiOf = (s: DartboardSegment) => [DRAWN_RADIUS.get(s.radiusInner)!, DRAWN_RADIUS.get(s.radiusOuter)!];
const isBull = (s: DartboardSegment) => s.score === 25;

function circle(r: number): string {
  return `M${-r} 0A${r} ${r} 0 1 0 ${r} 0A${r} ${r} 0 1 0 ${-r} 0Z`;
}

/** Path of one segment; the single bull is a ring and needs fill-rule evenodd. */
export function segmentPath(segment: DartboardSegment): string {
  const [inner, outer] = radiiOf(segment);
  if (isBull(segment)) return circle(outer) + (inner > 0 ? circle(inner) : "");

  const at = (r: number, angle: number) => {
    const { x, y } = polarPoint(r, angle);
    return `${x} ${y}`;
  };
  const { angleStart: start, angleEnd: end } = segment;
  return (
    `M${at(outer, end)}A${outer} ${outer} 0 0 1 ${at(outer, start)}` +
    `L${at(inner, start)}A${inner} ${inner} 0 0 0 ${at(inner, end)}Z`
  );
}

export interface BoardShape {
  key: string;
  score: number;
  multiplier: number;
  /** One path, or two for a single (inner and outer). */
  paths: string[];
  /** Where a tooltip points to; for singles the wider outer part. */
  anchor: { x: number; y: number };
}

export const BOARD_SHAPES: ReadonlyMap<string, BoardShape> = DARTBOARD_SEGMENTS.reduce((shapes, segment) => {
  const key = segmentKey(segment.score, segment.multiplier);
  const [inner, outer] = radiiOf(segment);
  const anchor = isBull(segment)
    ? { x: 0, y: -(inner + outer) / 2 || 0 }
    : polarPoint((inner + outer) / 2, (segment.angleStart + segment.angleEnd) / 2);
  const shape = shapes.get(key);
  if (shape) {
    shape.paths.push(segmentPath(segment));
    shape.anchor = anchor;
  } else {
    shapes.set(key, { key, score: segment.score, multiplier: segment.multiplier, paths: [segmentPath(segment)], anchor });
  }
  return shapes;
}, new Map<string, BoardShape>());

export const BOARD_NUMBERS = DARTBOARD_NUMBERS.map((number) => {
  const { angleStart, angleEnd } = DARTBOARD_SEGMENTS.find((s) => s.id === `double-${number}`)!;
  return { number, ...polarPoint(NUMBER_RADIUS, (angleStart + angleEnd) / 2) };
});
