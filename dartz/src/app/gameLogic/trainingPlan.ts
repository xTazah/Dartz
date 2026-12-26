/** What to practise today, and how past results compare. */
import type { CoachTips } from "../components/coach/types";
import {
  BULL,
  DrillKind,
  DrillSpec,
  isUsableBustScore,
  SCORING_TARGET,
  TrainingResult,
} from "./training";

export const SESSION_DRILLS = 3;
const DEFAULT_DOUBLE = 16;
/** From this many sessions on a change means something; 30 darts vary a lot. */
export const TREND_SESSIONS = 6;
const TREND_WINDOW = 3;

export interface Recommendation extends DrillSpec {
  /** The coach tip behind it, or null for a filler drill. */
  tip: CoachTips["weaknesses"][number] | null;
}

export const bustScoreOf = (tips: CoachTips | undefined): number | undefined => {
  const tip = tips?.weaknesses.find((t) => t.kind === "bustScore");
  return tip?.kind === "bustScore" && isUsableBustScore(tip.score) ? tip.score : undefined;
};

/** A spec for a drill of one's own choosing; the checkout drill picks up the bust score. */
export function drillSpec(drill: DrillKind, target: number | null, tips: CoachTips | undefined): DrillSpec {
  return drill === "checkout" ? { drill, target: null, bustScore: bustScoreOf(tips) } : { drill, target };
}

/** Drills for the coach's weaknesses, filled up to three different ones. */
export function recommendDrills(tips: CoachTips | undefined): Recommendation[] {
  const picks: Recommendation[] = [];
  const add = (drill: DrillKind, target: number | null, tip: Recommendation["tip"]) => {
    if (picks.length === SESSION_DRILLS || picks.some((p) => p.drill === drill && p.target === target)) return;
    picks.push({ ...drillSpec(drill, target, tips), tip });
  };

  for (const tip of tips?.weaknesses ?? []) {
    if (tip.kind === "weakDouble") add("double", tip.n, tip);
    else if (tip.kind === "weakNumber") add("number", tip.n, tip);
    else if (tip.kind === "drift") add("scoring", SCORING_TARGET, tip);
    else if (tip.kind === "bustScore") add("checkout", null, tip);
  }

  const fill = (drill: DrillKind, target: number | null) => {
    if (!picks.some((p) => p.drill === drill)) add(drill, target, null);
  };
  fill("scoring", SCORING_TARGET);
  fill("double", tips?.progress?.double ?? DEFAULT_DOUBLE);
  fill("checkout", null);
  return picks;
}

/** Points per turn for the scoring drill, otherwise the hit rate (0 to 1). */
export const resultValue = ({ drill, hits, attempts, points }: Omit<TrainingResult, "id" | "finishedAt" | "target">) =>
  drill === "scoring" ? points / (attempts / 3) : hits / attempts;

export const formatValue = (drill: DrillKind, value: number): string =>
  drill === "scoring" ? `${Math.round(value * 10) / 10}` : `${Math.round(value * 100)}%`;

export const drillName = (drill: DrillKind, target: number | null): string => {
  switch (drill) {
    case "double":
      return target === BULL ? "Bull (D25)" : `Double ${target}`;
    case "number":
      return `Number ${target}`;
    case "scoring":
      return `Scoring on ${target}`;
    case "checkout":
      return "Checkouts";
  }
};

export interface DrillHistory {
  drill: DrillKind;
  target: number | null;
  sessions: number;
  /** Results over time, oldest first. */
  values: number[];
  first: number;
  last: number;
  best: number;
  /** Average of the first three against the latest three sessions, from six sessions on. */
  trend: { from: number; to: number } | null;
}

const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** One entry per drill and target, the most recently played first. `results` are newest first. */
export function drillHistories(results: TrainingResult[]): DrillHistory[] {
  const groups = new Map<string, TrainingResult[]>();
  for (const result of results) {
    const key = `${result.drill}/${result.target}`;
    const group = groups.get(key);
    if (group) group.push(result);
    else groups.set(key, [result]);
  }

  return Array.from(groups.values(), (group) => {
    const values = group.map(resultValue).reverse();
    return {
      drill: group[0].drill,
      target: group[0].target,
      sessions: values.length,
      values,
      first: values[0],
      last: values[values.length - 1],
      best: Math.max(...values),
      trend:
        values.length < TREND_SESSIONS
          ? null
          : { from: average(values.slice(0, TREND_WINDOW)), to: average(values.slice(-TREND_WINDOW)) },
    };
  });
}

/** The latest earlier session of the same drill. `results` are newest first. */
export function previousResult(
  results: TrainingResult[],
  drill: DrillKind,
  target: number | null,
  excludeId: number | undefined
): TrainingResult | undefined {
  return results.find((r) => r.drill === drill && r.target === target && r.id !== excludeId);
}
