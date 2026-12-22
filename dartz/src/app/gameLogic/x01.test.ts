import { describe, expect, it } from "vitest";
import { isLegalFinish, simulateX01Turn, TurnDartValue } from "./x01";

const d = (score: number, multiplier = 1): TurnDartValue => ({ score, multiplier });

describe("simulateX01Turn", () => {
  it("subtracts a normal turn", () => {
    const r = simulateX01Turn(501, [d(20, 3), d(20, 3), d(20, 3)], "double");
    expect(r).toMatchObject({ remaining: 321, scored: 180, bust: false, finished: false, dartsUsed: 3 });
  });

  it("previews partial turns", () => {
    expect(simulateX01Turn(301, [d(19, 3)], "double").remaining).toBe(244);
    expect(simulateX01Turn(301, [], "double").remaining).toBe(301);
  });

  it("finishes on a double and ignores later darts", () => {
    const r = simulateX01Turn(40, [d(20, 2), d(20, 3)], "double");
    expect(r).toMatchObject({ remaining: 0, finished: true, bust: false, dartsUsed: 1 });
  });

  it("treats the bullseye as a double", () => {
    expect(simulateX01Turn(50, [d(25, 2)], "double").finished).toBe(true);
    expect(simulateX01Turn(25, [d(25, 1)], "double").bust).toBe(true);
  });

  it("busts below zero, on 1 and on an illegal finishing dart (double out)", () => {
    expect(simulateX01Turn(40, [d(20, 3)], "double")).toMatchObject({ bust: true, remaining: 40, scored: 0 });
    expect(simulateX01Turn(21, [d(20)], "double").bust).toBe(true);
    expect(simulateX01Turn(20, [d(20)], "double").bust).toBe(true);
    expect(simulateX01Turn(60, [d(20, 3)], "double").bust).toBe(true);
  });

  it("stops at the busting dart", () => {
    expect(simulateX01Turn(10, [d(20), d(1)], "double").dartsUsed).toBe(1);
  });

  it("master out allows doubles and trebles but not singles", () => {
    expect(simulateX01Turn(60, [d(20, 3)], "master").finished).toBe(true);
    expect(simulateX01Turn(40, [d(20, 2)], "master").finished).toBe(true);
    expect(simulateX01Turn(20, [d(20)], "master").bust).toBe(true);
    expect(simulateX01Turn(21, [d(20)], "master").bust).toBe(true);
  });

  it("straight out allows any finish and a remainder of 1", () => {
    expect(simulateX01Turn(20, [d(20)], "straight").finished).toBe(true);
    expect(simulateX01Turn(21, [d(20)], "straight")).toMatchObject({ bust: false, remaining: 1 });
    expect(simulateX01Turn(19, [d(20)], "straight").bust).toBe(true);
  });
});

describe("isLegalFinish", () => {
  it("never finishes on a miss", () => {
    expect(isLegalFinish(d(0), "straight")).toBe(false);
  });
});
