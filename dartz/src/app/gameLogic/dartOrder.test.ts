import { describe, expect, it } from "vitest";
import { bestOrder } from "./dartOrder";

const S = (score: number) => ({ score, multiplier: 1 });
const D = (score: number) => ({ score, multiplier: 2 });
const T = (score: number) => ({ score, multiplier: 3 });

describe("bestOrder", () => {
  it("puts the double of a checkout last", () => {
    expect(bestOrder([D(10), S(20)], 40, "501", "double")).toEqual([S(20), D(10)]);
    expect(bestOrder([D(20), T(20), T(20)], 160, "501", "double")).toEqual([T(20), T(20), D(20)]);
  });

  it("lets a finishing dart come before darts that no longer count", () => {
    expect(bestOrder([S(1), S(5), D(20)], 40, "501", "double")[0]).toEqual(D(20));
  });

  it("keeps the order when it does not matter", () => {
    expect(bestOrder([S(5), T(20), S(1)], 501, "501", "double")).toEqual([S(5), T(20), S(1)]);
    expect(bestOrder([T(20), S(5)], 20, "501", "double")).toEqual([T(20), S(5)]);
    expect(bestOrder([], 501, "501", "double")).toEqual([]);
  });

  it("sorts the targets of a sequence", () => {
    expect(bestOrder([S(3), S(1), S(2)], 1, "around-the-clock", "double")).toEqual([S(1), S(2), S(3)]);
  });
});
