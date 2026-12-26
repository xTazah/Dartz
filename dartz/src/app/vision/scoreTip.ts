import { hitAt } from "./board";
import { alongDart } from "./findDarts";
import type { LocatedDart } from "./locateDarts";
import type { CameraPose } from "./pose";
import type { DetectedDart, Hit } from "./types";

/** Typical error of a tip in board units: across the dart, and along it, where the point fades into the board. */
const ACROSS = 0.8 / 170;
const ALONG = 1.6 / 170;
/** An alternative has to be at least this likely to be worth offering. */
const WORTH_OFFERING = 0.08;

/** The segment of a tip, how likely it is, and which others it may be. */
export function scoreTip({ tip, streak, hidden }: LocatedDart, pose: CameraPose): DetectedDart {
  const tail = alongDart({ tip, tilt: streak.tilt }, 0.5, pose);
  const length = Math.hypot(tail.x - tip.x, tail.y - tip.y);
  // Seen from the front a dart is hardly longer than wide and hides its own tip.
  const along = (hidden ? 3 : 1) * ALONG * Math.max(1, 0.25 / Math.max(length, 0.05));
  const [dx, dy] = length > 1e-6 ? [(tail.x - tip.x) / length, (tail.y - tip.y) / length] : [1, 0];
  const shares = new Map<string, { hit: Hit; share: number }>();
  let total = 0;
  for (let i = -6; i <= 6; i++) {
    for (let j = -6; j <= 6; j++) {
      const [u, v] = [(i * along) / 2, (j * ACROSS) / 2];
      const hit = hitAt({ x: tip.x + dx * u - dy * v, y: tip.y + dy * u + dx * v });
      const weight = Math.exp(-(i * i + j * j) / 8);
      const key = `${hit.score}x${hit.multiplier}`;
      const entry = shares.get(key) ?? { hit, share: 0 };
      entry.share += weight;
      shares.set(key, entry);
      total += weight;
    }
  }
  const hit = hitAt(tip);
  const own = shares.get(`${hit.score}x${hit.multiplier}`)!;
  const alternatives = Array.from(shares.values())
    .filter((s) => s !== own && s.share / total > WORTH_OFFERING)
    .sort((a, b) => b.share - a.share)
    .map((s) => s.hit);
  return { ...hit, position: tip, confidence: (own.share / total) * Math.min(1, streak.score / 0.7), alternatives };
}
