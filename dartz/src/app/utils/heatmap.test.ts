import { describe, expect, it } from "vitest";
import { BOARD_NUMBERS, BOARD_SHAPES, polarPoint } from "./boardGeometry";
import { describeSegment, formatShare, heatLevel, moveOnBoard, positionKey, summarizeSegments } from "./heatmap";

const row = (baseScore: number, multiplier: number, count: number) => ({ baseScore, multiplier, count });

describe("summarizeSegments", () => {
  const summary = summarizeSegments([row(0, 1, 5), row(16, 2, 3), row(20, 1, 10), row(20, 3, 10), row(25, 2, 2)]);

  it("counts misses in the total but not as a segment", () => {
    expect(summary.total).toBe(30);
    expect(summary.misses).toBe(5);
    expect(summary.max).toBe(10);
    expect(summary.counts.has("0x1")).toBe(false);
  });

  it("ranks by count, ties by value", () => {
    expect(summary.ranked.map((s) => s.label)).toEqual(["T20", "20", "D16", "D-BULL"]);
  });

  it("handles no darts", () => {
    expect(summarizeSegments([])).toMatchObject({ total: 0, misses: 0, max: 0, ranked: [] });
  });
});

describe("colour scale and shares", () => {
  it("softens with a square root and keeps untouched at zero", () => {
    expect(heatLevel(0, 100)).toBe(0);
    expect(heatLevel(25, 100)).toBe(0.5);
    expect(heatLevel(100, 100)).toBe(1);
    expect(heatLevel(3, 0)).toBe(0);
  });

  it("formats shares", () => {
    expect(formatShare(41, 788)).toBe("5.2%");
    expect(formatShare(1, 5000)).toBe("<0.1%");
    expect(formatShare(0, 0)).toBe("0%");
    expect(describeSegment("T20", 1, 2)).toBe("T20: 1 dart, 50.0%");
  });
});

describe("board", () => {
  const anchor = (key: string) => BOARD_SHAPES.get(key)!.anchor;

  it("has one shape per segment, singles drawn twice", () => {
    expect(BOARD_SHAPES.size).toBe(62);
    expect(BOARD_SHAPES.get("20x1")!.paths).toHaveLength(2);
    expect(BOARD_SHAPES.get("20x3")!.paths).toHaveLength(1);
  });

  it("has 20 on top and runs clockwise", () => {
    expect(anchor("20x3").x).toBeCloseTo(0);
    expect(anchor("20x3").y).toBeLessThan(0);
    expect(anchor("1x2").x).toBeGreaterThan(0); // right of the 20
    expect(anchor("5x2").x).toBeLessThan(0);
    expect(anchor("3x2").y).toBeGreaterThan(0); // bottom
    expect(anchor("6x2").x).toBeGreaterThan(80); // right
    expect(anchor("11x2").x).toBeLessThan(-80); // left
    expect(anchor("16x2").x).toBeLessThan(0); // bottom left
    expect(anchor("16x2").y).toBeGreaterThan(0);
    expect(BOARD_NUMBERS[0]).toMatchObject({ number: 20, x: 0, y: -111 });
  });

  it("flips the y axis", () => {
    expect(polarPoint(10, Math.PI / 2)).toEqual({ x: 0, y: -10 });
  });

  it("moves with the arrow keys", () => {
    const top = { ring: "triple", index: 0 } as const;
    expect(positionKey(moveOnBoard(top, "ArrowRight")!)).toBe("1x3");
    expect(positionKey(moveOnBoard(top, "ArrowLeft")!)).toBe("5x3");
    expect(positionKey(moveOnBoard(top, "ArrowUp")!)).toBe("20x1");
    expect(positionKey(moveOnBoard(top, "ArrowDown")!)).toBe("25x1");
    expect(moveOnBoard(top, "Enter")).toBeNull();
  });
});
