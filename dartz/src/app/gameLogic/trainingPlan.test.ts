import { describe, expect, it } from "vitest";
import type { CoachTip, CoachTips } from "../components/coach/types";
import { TrainingResult } from "./training";
import { drillHistories, formatValue, previousResult, recommendDrills } from "./trainingPlan";

const tips = (weaknesses: CoachTip[], progressDouble?: number): CoachTips => ({
  dartsAnalysed: 100,
  weaknesses,
  strength: null,
  progress: progressDouble ? { double: progressDouble, attempts: 1, otherAttempts: 0, needed: 20 } : null,
});
const rate = { hits: 1, attempts: 30, othersRate: 0.2 };
const weakDouble: CoachTip = { kind: "weakDouble", n: 8, ...rate };
const weakNumber: CoachTip = { kind: "weakNumber", n: 19, ...rate };
const drift: CoachTip = { kind: "drift", side: "left", fives: 20, ones: 5 };
const bust = (score: number): CoachTip => ({ kind: "bustScore", score, busts: 3, turns: 6 });
const specs = (t: CoachTips | undefined) =>
  recommendDrills(t).map((r) => [r.drill, r.target, r.tip?.kind ?? null]);

describe("recommendDrills", () => {
  it("has three drills without any tips", () => {
    const plain = [["scoring", 20, null], ["double", 16, null], ["checkout", null, null]];
    expect(specs(undefined)).toEqual(plain);
    expect(specs(tips([]))).toEqual(plain);
  });

  it("starts with the double the coach is still collecting", () => {
    expect(specs(tips([], 12))[1]).toEqual(["double", 12, null]);
  });

  it("follows the weaknesses and fills up", () => {
    expect(specs(tips([weakNumber]))).toEqual([
      ["number", 19, "weakNumber"],
      ["scoring", 20, null],
      ["double", 16, null],
    ]);
    expect(specs(tips([weakDouble, drift]))).toEqual([
      ["double", 8, "weakDouble"],
      ["scoring", 20, "drift"],
      ["checkout", null, null],
    ]);
  });

  it("stops at three", () => {
    expect(specs(tips([weakDouble, weakNumber, drift, bust(32)]))).toHaveLength(3);
  });

  it("brings the bust score into the checkout drill if it can be finished", () => {
    expect(recommendDrills(tips([bust(32)]))[0]).toMatchObject({ drill: "checkout", bustScore: 32 });
    expect(recommendDrills(tips([bust(169)]))[0].bustScore).toBeUndefined();
  });
});

const result = (id: number, hits: number, target = 16): TrainingResult => ({
  id,
  drill: "double",
  target,
  hits,
  attempts: 30,
  points: 0,
  finishedAt: "2026-12-01T00:00:00Z",
});

describe("drillHistories", () => {
  // Newest first, as the server sends them.
  const results = (hits: number[]) => hits.map((h, i) => result(hits.length - i, h)).reverse();
  const newestFirst = (oldestFirst: number[]) => results(oldestFirst);

  it("groups by drill and target, with first, last and best", () => {
    const histories = drillHistories([result(3, 9), result(2, 3, 8), result(1, 6)]);
    expect(histories.map((h) => [h.target, h.sessions, h.first, h.last, h.best])).toEqual([
      [16, 2, 0.2, 0.3, 0.3],
      [8, 1, 0.1, 0.1, 0.1],
    ]);
  });

  it("shows a trend only from six sessions on", () => {
    expect(drillHistories(newestFirst([3, 3, 3, 6, 6]))[0].trend).toBeNull();
    const [history] = drillHistories(newestFirst([3, 3, 3, 15, 6, 6, 6]));
    expect(history.values[0]).toBe(0.1);
    expect(history.trend).toEqual({ from: expect.closeTo(0.1), to: expect.closeTo(0.2) });
  });

  it("shows points per turn for scoring and rates for the rest", () => {
    const scoring = { ...result(1, 12), drill: "scoring" as const, target: 20, points: 410 };
    expect(formatValue("scoring", drillHistories([scoring])[0].last)).toBe("41");
    expect(formatValue("double", 7 / 30)).toBe("23%");
  });

  it("compares with the latest other session", () => {
    const list = [result(3, 9), result(2, 3), result(1, 6, 8)];
    expect(previousResult(list, "double", 16, 3)?.id).toBe(2);
    expect(previousResult(list, "double", 16, undefined)?.id).toBe(3);
    expect(previousResult(list, "double", 20, 3)).toBeUndefined();
  });
});
