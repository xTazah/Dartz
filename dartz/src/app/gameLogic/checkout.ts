/**
 * Checkout ("finishing") suggestions for X01 modes (301 / 501 / 701).
 *
 * A leg is finished by reducing the score to exactly zero with a legal last
 * dart. Which darts are legal depends on the lobby's out mode:
 *   - double out:   a double, or the bullseye (double 25),
 *   - master out:   a double or a treble (bullseye included),
 *   - straight out: any dart that scores.
 * Routes are derived instead of looked up in a table, so every suggestion is
 * guaranteed to add up to the score and to end on a legal finishing dart.
 *
 * Route preference, in order:
 *   1. fewest darts,
 *   2. leave the most favourable finishing dart,
 *   3. prefer "clean" setup darts (singles, trebles, outer bull) over doubles,
 *   4. score as much as possible with the earliest dart.
 */

import type { OutMode } from "@/app/utils/types";

/** Highest double-out finish (T20 T20 Bull). */
export const MAX_CHECKOUT = 170;

/** Highest finish for an out mode: 170 double out, 180 (T20 T20 T20) otherwise. */
export const maxCheckout = (outMode: OutMode = "double"): number =>
  outMode === "double" ? MAX_CHECKOUT : 180;

export type CheckoutMultiplier = 1 | 2 | 3;

export interface CheckoutDart {
  /** Board segment: 1-20, or 25 for the bull. */
  segment: number;
  multiplier: CheckoutMultiplier;
}

/** Points scored by a single dart. */
export const dartValue = (dart: CheckoutDart): number =>
  dart.segment * dart.multiplier;

const single = (segment: number): CheckoutDart => ({ segment, multiplier: 1 });
const double = (segment: number): CheckoutDart => ({ segment, multiplier: 2 });
const treble = (segment: number): CheckoutDart => ({ segment, multiplier: 3 });

const range = (from: number, to: number): number[] => {
  const out: number[] = [];
  for (let i = from; i >= to; i--) out.push(i);
  return out;
};

/**
 * Doubles ordered by how happy a player is to be left on them. Even doubles
 * that split down nicely come first; the bullseye is a last resort and is only
 * reached for scores that cannot finish any other way (170, 167, 164, 161).
 */
const DOUBLE_PREFERENCE = [20, 16, 12, 10, 8, 18, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1];

/** Legal finishing darts per out mode, most preferred first. */
const FINISH_DARTS: Record<OutMode, CheckoutDart[]> = {
  double: [...DOUBLE_PREFERENCE.map(double), double(25)],
  master: [...DOUBLE_PREFERENCE.map(double), ...range(20, 1).map(treble), double(25)],
  straight: [
    ...range(20, 1).map(single),
    single(25),
    ...DOUBLE_PREFERENCE.map(double),
    double(25),
    ...range(20, 1).map(treble),
  ],
};

/** The highest a single dart can score (T20). */
const MAX_DART = 60;

/** Lowest finishable score for an out mode. */
const minCheckout = (outMode: OutMode): number => (outMode === "straight" ? 1 : 2);

/** The double that scores exactly `value`, or null when no double does. */
function doubleDart(value: number): CheckoutDart | null {
  if (value === 50) return double(25);
  if (value % 2 !== 0) return null;
  const segment = value / 2;
  return segment >= 1 && segment <= 20 ? double(segment) : null;
}

/** The preferred legal finishing dart worth exactly `value`, or null. */
function finishDart(value: number, outMode: OutMode): CheckoutDart | null {
  return FINISH_DARTS[outMode].find((d) => dartValue(d) === value) ?? null;
}

/**
 * The dart a player would actually throw to score `value` on the way to a
 * finish. Singles are preferred over trebles of the same value (3 is easier
 * than T1) and doubles are only used as setup darts when nothing else scores
 * that value, since landing in a double mid-turn is an awkward thing to aim for.
 */
function setupDart(value: number, allowDouble: boolean): CheckoutDart | null {
  if (value >= 1 && value <= 20) return single(value);
  if (value === 25) return single(25);
  if (value % 3 === 0 && value / 3 <= 20) return treble(value / 3);
  return allowDouble ? doubleDart(value) : null;
}

/** One setup dart followed by a finishing dart. */
function twoDartRoute(score: number, allowDouble: boolean, outMode: OutMode): CheckoutDart[] | null {
  for (const finish of FINISH_DARTS[outMode]) {
    const rest = score - dartValue(finish);
    if (rest < 1 || rest > MAX_DART) continue;

    const setup = setupDart(rest, allowDouble);
    if (setup) return [setup, finish];
  }
  return null;
}

/** Two setup darts followed by a finishing dart, scoring as high as possible first. */
function threeDartRoute(score: number, allowDouble: boolean, outMode: OutMode): CheckoutDart[] | null {
  for (const finish of FINISH_DARTS[outMode]) {
    const rest = score - dartValue(finish);
    if (rest < 2 || rest > MAX_DART * 2) continue;

    for (let value = Math.min(MAX_DART, rest - 1); value >= 1; value--) {
      const first = setupDart(value, allowDouble);
      if (!first) continue;

      const remainder = rest - value;
      if (remainder > MAX_DART) break; // every smaller first dart leaves even more

      const second = setupDart(remainder, allowDouble);
      if (second) return [first, second, finish];
    }
  }
  return null;
}

/**
 * Best route from `score` using at most `dartsRemaining` darts under
 * `outMode`, or null when the score cannot be finished (busts, scores above
 * the mode's maximum, and impossible scores such as 169 in double out).
 */
export function getCheckout(
  score: number,
  dartsRemaining = 3,
  outMode: OutMode = "double"
): CheckoutDart[] | null {
  if (!Number.isInteger(score) || score < minCheckout(outMode) || score > maxCheckout(outMode)) {
    return null;
  }

  const darts = Math.min(3, dartsRemaining);
  if (darts < 1) return null;

  const oneDart = finishDart(score, outMode);
  if (oneDart) return [oneDart];

  if (darts >= 2) {
    const route = twoDartRoute(score, false, outMode) ?? twoDartRoute(score, true, outMode);
    if (route) return route;
  }

  if (darts >= 3) {
    const route = threeDartRoute(score, false, outMode) ?? threeDartRoute(score, true, outMode);
    if (route) return route;
  }

  return null;
}

/** Darts-notation label for a single dart: "T20", "D16", "Bull", "25", "18". */
export function formatCheckoutDart(dart: CheckoutDart): string {
  if (dart.segment === 25) return dart.multiplier === 2 ? "Bull" : "25";
  if (dart.multiplier === 3) return `T${dart.segment}`;
  if (dart.multiplier === 2) return `D${dart.segment}`;
  return `${dart.segment}`;
}

/** Darts-notation label for a whole route: "T20 T20 Bull". */
export const formatCheckout = (route: CheckoutDart[]): string =>
  route.map(formatCheckoutDart).join(" ");

/**
 * Formatted checkout suggestion, or an empty string when there is no finish.
 * Convenience wrapper for rendering the hint under a player's score.
 */
export function getCheckoutPath(
  score: number,
  dartsRemaining = 3,
  outMode: OutMode = "double"
): string {
  const route = getCheckout(score, dartsRemaining, outMode);
  return route ? formatCheckout(route) : "";
}

export default getCheckoutPath;
