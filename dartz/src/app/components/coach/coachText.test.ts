import { describe, expect, it } from "vitest";
import { describeProgress, describeTip } from "./coachText";

const rate = { n: 16, hits: 3, attempts: 31, othersRate: 0.2417 };
const drift = (side: "left" | "right", fives: number, ones: number) =>
  describeTip({ kind: "drift", side, fives, ones });

describe("describeTip", () => {
  it("names the weak double or number with both rates", () => {
    expect(describeTip({ kind: "weakDouble", ...rate })).toEqual({
      title: "D16 is a weak spot",
      detail: "3 of 31 hit (10%). Your other doubles: 24%.",
    });
    expect(describeTip({ kind: "weakNumber", ...rate })).toEqual({
      title: "The 16 is a weak spot",
      detail: "3 of 31 hit (10%). Your other numbers: 24%.",
    });
  });

  it("names a strong double", () => {
    expect(describeTip({ kind: "strongDouble", n: 20, hits: 9, attempts: 31, othersRate: 0.1 })).toEqual({
      title: "D20 is a strong double",
      detail: "9 of 31 hit (29%).",
    });
  });

  it("says which way the darts drift", () => {
    expect(drift("left", 42, 21)).toEqual({
      title: "You drift left on 20",
      detail: "You hit the 5 twice as often as the 1 (42 vs 21).",
    });
    expect(drift("right", 10, 30)).toEqual({
      title: "You drift right on 20",
      detail: "You hit the 1 3 times as often as the 5 (30 vs 10).",
    });
  });

  it("never rounds a ratio up", () => {
    expect(drift("left", 39, 20).detail).toBe("You hit the 5 1.9 times as often as the 1 (39 vs 20).");
    expect(drift("left", 20, 0).detail).toBe("You hit the 5 20 times and never the 1.");
  });

  it("counts the busts", () => {
    expect(describeTip({ kind: "bustScore", score: 32, busts: 3, turns: 6 })).toEqual({
      title: "You often bust on 32",
      detail: "3 of 6 turns.",
    });
  });
});

describe("describeProgress", () => {
  const at = (attempts: number, otherAttempts: number) =>
    describeProgress({ double: 16, attempts, otherAttempts, needed: 20 });

  it("explains where doubles come from before the first one", () => {
    expect(describeProgress(null).detail).toContain("X01 matches with double out and from Double Training");
  });

  it("counts the darts that are still missing", () => {
    expect(at(12, 40)).toEqual({ title: "8 more darts at D16 until the coach can judge your doubles", detail: undefined });
    expect(at(19, 5)).toEqual({
      title: "1 more dart at D16 until the coach can judge your doubles",
      detail: "It also needs 20 darts at other doubles to compare with (5 so far).",
    });
    expect(at(25, 12).title).toBe("8 more darts at other doubles until the coach can judge D16");
  });

  it("says so when there is enough data but nothing to report", () => {
    expect(at(25, 40).title).toBe("Nothing stands out yet");
  });
});
