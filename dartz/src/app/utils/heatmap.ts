import { DARTBOARD_NUMBERS, formatScoreLabel } from "./dartboardSegments";
import { Multiplier, SegmentCount } from "./types";

/** Inner and outer single share a key: they are stored as the same thing. */
export const segmentKey = (score: number, multiplier: number) => `${score}x${multiplier}`;

export const segmentLabel = (score: number, multiplier: Multiplier) => formatScoreLabel(score, multiplier);

export interface SegmentStat {
  key: string;
  label: string;
  count: number;
}

export interface HeatmapSummary {
  /** Every dart thrown, misses included. */
  total: number;
  misses: number;
  /** Counts of the darts that hit the board, by segment key. */
  counts: ReadonlyMap<string, number>;
  /** Largest segment count; misses are not a segment. */
  max: number;
  /** Segments with at least one dart, most hit first. */
  ranked: SegmentStat[];
}

export function summarizeSegments(rows: readonly SegmentCount[]): HeatmapSummary {
  const counts = new Map<string, number>();
  const ranked: SegmentStat[] = [];
  let total = 0;
  let misses = 0;

  for (const { baseScore, multiplier, count } of rows) {
    total += count;
    if (baseScore === 0) {
      misses += count;
      continue;
    }
    const key = segmentKey(baseScore, multiplier);
    counts.set(key, count);
    ranked.push({ key, label: segmentLabel(baseScore, multiplier), count });
  }

  // Ties: the higher value first (T20 before S20).
  const value = (s: SegmentStat) => s.key.split("x").reduce((a, b) => a * Number(b), 1);
  ranked.sort((a, b) => b.count - a.count || value(b) - value(a));

  return { total, misses, counts, max: ranked[0]?.count ?? 0, ranked };
}

/**
 * Position on the colour scale, 0 (untouched) to 1 (most hit). Square root, so the
 * large single areas do not leave trebles and doubles looking untouched.
 */
export function heatLevel(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return Math.sqrt(Math.min(count, max) / max);
}

export function formatShare(count: number, total: number): string {
  if (total <= 0 || count <= 0) return "0%";
  const percent = (count / total) * 100;
  return percent < 0.1 ? "<0.1%" : `${percent.toFixed(1)}%`;
}

export function describeSegment(label: string, count: number, total: number): string {
  return `${label}: ${count} ${count === 1 ? "dart" : "darts"}, ${formatShare(count, total)}`;
}

export type Ring = "dbull" | "bull" | "triple" | "single" | "double";

/** From the centre outwards, as arrow keys walk them. */
export const RINGS: readonly Ring[] = ["dbull", "bull", "triple", "single", "double"];

const RING_MULTIPLIER = { triple: 3, single: 1, double: 2 } as const;

export interface BoardPosition {
  ring: Ring;
  /** Index into DARTBOARD_NUMBERS; kept while on a bull. */
  index: number;
}

export function positionKey({ ring, index }: BoardPosition): string {
  if (ring === "dbull") return segmentKey(25, 2);
  if (ring === "bull") return segmentKey(25, 1);
  return segmentKey(DARTBOARD_NUMBERS[index], RING_MULTIPLIER[ring]);
}

/** Left/right go round the board, up/down go out and in. `null` for other keys. */
export function moveOnBoard(position: BoardPosition, key: string): BoardPosition | null {
  const { ring, index } = position;
  const size = DARTBOARD_NUMBERS.length;
  switch (key) {
    case "ArrowRight":
      return { ring, index: (index + 1) % size };
    case "ArrowLeft":
      return { ring, index: (index + size - 1) % size };
    case "ArrowUp":
      return { ring: RINGS[Math.min(RINGS.indexOf(ring) + 1, RINGS.length - 1)], index };
    case "ArrowDown":
      return { ring: RINGS[Math.max(RINGS.indexOf(ring) - 1, 0)], index };
    default:
      return null;
  }
}
