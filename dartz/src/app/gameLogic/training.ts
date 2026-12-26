/**
 * The practice drills and the state of a running one. The server validates
 * results against its own copy of these rules (api/Service/TrainingDrills.cs).
 */
import { getCheckout, MAX_CHECKOUT } from "./checkout";
import { simulateX01Turn, TurnDartValue } from "./x01";

export type DrillKind = "double" | "number" | "scoring" | "checkout";

export const DRILL_DARTS = 30;
export const DARTS_PER_TURN = 3;
export const CHECKOUT_ATTEMPTS = 10;
export const SCORING_TARGET = 20;
export const BULL = 25;

const NUMBERS = Array.from({ length: 20 }, (_, i) => i + 1);

/** The targets each drill can be played at; none for the checkout drill. */
export const DRILL_TARGETS: Record<DrillKind, readonly number[]> = {
  double: [...NUMBERS, BULL],
  number: NUMBERS,
  scoring: [SCORING_TARGET],
  checkout: [],
};

/** Checkout drill: range of the random scores, and how often a bust score comes up. */
export const CHECKOUT_RANGE = { min: 21, max: 80 };
const BUST_SCORE_POSITIONS = [1, 4, 7];

export interface DrillSpec {
  drill: DrillKind;
  target: number | null;
  /** Checkout drill only: a score the player often busts on. */
  bustScore?: number;
}

export interface DrillState {
  drill: DrillKind;
  target: number | null;
  /** Checkout drill: the score of each attempt. */
  scores: number[];
  /** Every dart entered so far. Everything else follows from these. */
  darts: TurnDartValue[];
}

export type DrillAction = ({ type: "dart" } & TurnDartValue) | { type: "undo" };

export type CheckoutOutcome = "finished" | "bust" | "missed";

/** What is sent to the server. */
export interface NewTrainingResult {
  drill: DrillKind;
  target: number | null;
  hits: number;
  attempts: number;
  points: number;
}

export interface TrainingResult extends NewTrainingResult {
  id: number;
  finishedAt: string;
}

/** Whether a score can be finished with three darts, double out. */
export const isFinishable = (score: number): boolean => getCheckout(score, DARTS_PER_TURN, "double") !== null;

export const isUsableBustScore = (score: number | undefined): score is number =>
  score !== undefined && score <= MAX_CHECKOUT && isFinishable(score);

/** Ten random finishes without repeats, except that a bust score takes three of them. */
export function pickCheckoutScores(bustScore: number | undefined, random: () => number = Math.random): number[] {
  const pool: number[] = [];
  for (let score = CHECKOUT_RANGE.min; score <= CHECKOUT_RANGE.max; score++) {
    if (score !== bustScore && isFinishable(score)) pool.push(score);
  }
  const bust = isUsableBustScore(bustScore) ? bustScore : null;

  return Array.from({ length: CHECKOUT_ATTEMPTS }, (_, i) => {
    if (bust !== null && BUST_SCORE_POSITIONS.includes(i)) return bust;
    return pool.splice(Math.floor(random() * pool.length), 1)[0];
  });
}

export function createDrill({ drill, target, bustScore }: DrillSpec, random: () => number = Math.random): DrillState {
  return { drill, target, scores: drill === "checkout" ? pickCheckoutScores(bustScore, random) : [], darts: [] };
}

/** Splits the darts of a checkout drill into finished attempts and the running one. */
export function replayCheckout(scores: number[], darts: TurnDartValue[]) {
  const outcomes: CheckoutOutcome[] = [];
  let current: TurnDartValue[] = [];
  for (const dart of darts) {
    if (outcomes.length === scores.length) break;
    current.push(dart);
    const turn = simulateX01Turn(scores[outcomes.length], current, "double");
    if (!turn.finished && !turn.bust && current.length < DARTS_PER_TURN) continue;
    outcomes.push(turn.finished ? "finished" : turn.bust ? "bust" : "missed");
    current = [];
  }
  return { outcomes, current };
}

export function isComplete({ drill, scores, darts }: DrillState): boolean {
  return drill === "checkout"
    ? replayCheckout(scores, darts).outcomes.length === scores.length
    : darts.length >= DRILL_DARTS;
}

export function isHit(drill: DrillKind, target: number | null, dart: TurnDartValue): boolean {
  return dart.score === target && (drill !== "double" || dart.multiplier === 2);
}

export function resultOf({ drill, target, scores, darts }: DrillState): NewTrainingResult {
  if (drill === "checkout") {
    const hits = replayCheckout(scores, darts).outcomes.filter((o) => o === "finished").length;
    return { drill, target, hits, attempts: CHECKOUT_ATTEMPTS, points: 0 };
  }
  const hits = darts.filter((dart) => isHit(drill, target, dart));
  const points = drill === "scoring" ? hits.reduce((sum, d) => sum + d.score * d.multiplier, 0) : 0;
  return { drill, target, hits: hits.length, attempts: DRILL_DARTS, points };
}

function isDart({ score, multiplier }: TurnDartValue): boolean {
  const segment = Number.isInteger(score) && ((score >= 0 && score <= 20) || score === BULL);
  return segment && [1, 2, 3].includes(multiplier) && !(score === BULL && multiplier === 3);
}

export function drillReducer(state: DrillState, action: DrillAction): DrillState {
  if (action.type === "undo") {
    return state.darts.length === 0 ? state : { ...state, darts: state.darts.slice(0, -1) };
  }
  const dart = { score: action.score, multiplier: action.multiplier };
  if (!isDart(dart) || isComplete(state)) return state;
  return { ...state, darts: [...state.darts, dart] };
}
