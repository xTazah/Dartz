import { describe, expect, it } from "vitest";
import {
  createDrill,
  DrillSpec,
  DrillState,
  drillReducer,
  isComplete,
  isFinishable,
  pickCheckoutScores,
  replayCheckout,
  resultOf,
} from "./training";

const MISS = [0, 1] as const;

const play = (state: DrillState, ...darts: (readonly [number, number])[]) =>
  darts.reduce((s, [score, multiplier]) => drillReducer(s, { type: "dart", score, multiplier }), state);
const times = <T>(n: number, value: T) => Array<T>(n).fill(value);
const undo = (state: DrillState) => drillReducer(state, { type: "undo" });
const start = (spec: DrillSpec) => createDrill(spec);
const checkout = (...scores: number[]): DrillState => ({ drill: "checkout", target: null, scores, darts: [] });

describe("drillReducer", () => {
  it("counts only the double in the double drill", () => {
    const state = play(start({ drill: "double", target: 16 }), [16, 2], [16, 1], [8, 2], MISS);
    expect(resultOf(state)).toEqual({ drill: "double", target: 16, hits: 1, attempts: 30, points: 0 });
  });

  it("counts any multiplier in the number drill", () => {
    const state = play(start({ drill: "number", target: 7 }), [7, 1], [7, 2], [7, 3], [19, 1]);
    expect(resultOf(state).hits).toBe(3);
  });

  it("adds up the points of the scoring drill", () => {
    const state = play(start({ drill: "scoring", target: 20 }), [20, 1], [20, 2], [20, 3], MISS);
    expect(resultOf(state)).toEqual({ drill: "scoring", target: 20, hits: 3, attempts: 30, points: 120 });
  });

  it("is complete after 30 darts and ignores more", () => {
    const state = play(start({ drill: "double", target: 25 }), ...times(29, MISS));
    expect(isComplete(state)).toBe(false);
    const done = play(state, [25, 2]);
    expect(isComplete(done)).toBe(true);
    expect(play(done, [25, 2])).toBe(done);
    expect(resultOf(done).hits).toBe(1);
    expect(isComplete(undo(done))).toBe(false);
  });

  it("ignores darts that don't exist", () => {
    const state = start({ drill: "number", target: 5 });
    expect(play(state, [25, 3], [21, 1], [5, 4])).toBe(state);
  });

  it("undoes the last dart, and nothing at the start", () => {
    const state = start({ drill: "double", target: 16 });
    expect(undo(state)).toBe(state);
    expect(resultOf(undo(play(state, [16, 2], [16, 2]))).hits).toBe(1);
  });
});

describe("checkout drill", () => {
  it("moves on once finished, bust or after three darts", () => {
    const state = play(checkout(40, 32, 50, 60), [20, 2], [20, 2], [10, 1], MISS, MISS, [20, 1]);
    const { outcomes, current } = replayCheckout(state.scores, state.darts);
    expect(outcomes).toEqual(["finished", "bust", "missed"]);
    expect(current).toEqual([{ score: 20, multiplier: 1 }]);
  });

  it("is a bust to leave 1 or to finish without a double", () => {
    expect(replayCheckout([21, 40], play(checkout(21, 40), [20, 1], [20, 1], [20, 1]).darts).outcomes).toEqual([
      "bust",
      "bust",
    ]);
  });

  it("undoes across scores", () => {
    const finished = play(checkout(40, 32), [20, 2]);
    expect(replayCheckout(finished.scores, finished.darts).outcomes).toEqual(["finished"]);
    const back = undo(play(finished, [8, 1]));
    expect(undo(back).darts).toEqual([]);
    expect(replayCheckout(back.scores, back.darts).current).toEqual([]);
  });

  it("is over after the last score", () => {
    const done = play(checkout(40, 32), [20, 2], [16, 2]);
    expect(isComplete(done)).toBe(true);
    expect(play(done, [1, 1])).toBe(done);
    expect(resultOf(done)).toEqual({ drill: "checkout", target: null, hits: 2, attempts: 10, points: 0 });
  });
});

describe("pickCheckoutScores", () => {
  const sequence = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  it("picks ten different finishable scores from 21 to 80", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const scores = pickCheckoutScores(undefined, sequence(seed));
      expect(new Set(scores).size).toBe(10);
      expect(scores.every((s) => s >= 21 && s <= 80 && isFinishable(s))).toBe(true);
    }
  });

  it("uses a bust score three times, spread out", () => {
    for (const bust of [2, 32, 170]) {
      const scores = pickCheckoutScores(bust, sequence(bust));
      expect(scores).toHaveLength(10);
      expect(scores.flatMap((s, i) => (s === bust ? [i] : []))).toEqual([1, 4, 7]);
      expect(new Set(scores).size).toBe(8);
    }
  });

  it("leaves out a bust score that can't be finished", () => {
    for (const bust of [1, 169, 180]) {
      const scores = pickCheckoutScores(bust, sequence(3));
      expect(scores).not.toContain(bust);
      expect(new Set(scores).size).toBe(10);
    }
  });
});
