import type { OutMode, Throw } from "@/app/utils/types";

/**
 * Client-side mirror of the game server's X01 rules (301 / 501 / 701), used
 * for live previews while a turn is entered. The server stays authoritative.
 *
 * A turn is judged dart by dart:
 *  - reaching exactly 0 with a legal finishing dart wins; later darts are ignored,
 *  - going below 0, leaving a remainder that cannot be finished (1 in double
 *    or master out) or reaching 0 with an illegal finishing dart is a bust and
 *    the score goes back to what it was before the turn.
 * Bull (25 x2) counts as a double.
 */

export interface TurnDartValue {
  /** 0 (miss), 1-20 or 25. */
  score: number;
  /** 1, 2 or 3. */
  multiplier: number;
}

export interface X01TurnResult {
  /** Score after the turn (unchanged on a bust). */
  remaining: number;
  /** Points that count this turn (0 on a bust). */
  scored: number;
  bust: boolean;
  /** Leg won by this turn. */
  finished: boolean;
  /** Darts that count (all entered darts, or up to the finishing / busting dart). */
  dartsUsed: number;
}

export const dartPoints = (dart: TurnDartValue): number => dart.score * dart.multiplier;

/** Whether `dart` may be the last dart of a leg under `outMode`. */
export function isLegalFinish(dart: TurnDartValue, outMode: OutMode): boolean {
  if (dart.score <= 0) return false;
  switch (outMode) {
    case "straight":
      return true;
    case "master":
      return dart.multiplier === 2 || dart.multiplier === 3;
    case "double":
    default:
      return dart.multiplier === 2;
  }
}

/** Lowest score that can still be finished (1 cannot be finished on a double or treble). */
export const minFinishable = (outMode: OutMode): number => (outMode === "straight" ? 1 : 2);

/** Applies a (possibly partial) turn to `startScore`. */
export function simulateX01Turn(
  startScore: number,
  darts: TurnDartValue[],
  outMode: OutMode
): X01TurnResult {
  let remaining = startScore;

  for (let i = 0; i < darts.length; i++) {
    const dart = darts[i];
    remaining -= dartPoints(dart);

    if (remaining === 0) {
      if (isLegalFinish(dart, outMode)) {
        return { remaining: 0, scored: startScore, bust: false, finished: true, dartsUsed: i + 1 };
      }
      return bust(startScore, i + 1);
    }
    if (remaining < 0 || remaining < minFinishable(outMode)) {
      return bust(startScore, i + 1);
    }
  }

  return {
    remaining,
    scored: startScore - remaining,
    bust: false,
    finished: false,
    dartsUsed: darts.length,
  };
}

const bust = (startScore: number, dartsUsed: number): X01TurnResult => ({
  remaining: startScore,
  scored: 0,
  bust: true,
  finished: false,
  dartsUsed,
});

/** The three darts of a submitted turn, in order. */
export const throwDarts = (t: Throw): TurnDartValue[] => [
  { score: t.score1, multiplier: t.multiplier1 },
  { score: t.score2, multiplier: t.multiplier2 },
  { score: t.score3, multiplier: t.multiplier3 },
];

/** Raw points of a submitted turn (as recorded, ignoring bust rules). */
export const throwTotal = (t: Throw): number =>
  throwDarts(t).reduce((sum, d) => sum + dartPoints(d), 0);
