import { describe, expect, it } from "vitest";
import { BOARD_LOCK_CONFIDENCE } from "./board";
import { detectBoard, placementDistance, refineBoard } from "./detectBoard";
import { rotateSegments } from "./homography";
import { cameraPose } from "./pose";
import { cameraAt, drawBoard } from "./syntheticBoard";
import type { Homography } from "./types";

/** Largest distance between two placements in millimetres on the board. */
const errorMm = (found: Homography, camera: ReturnType<typeof cameraAt>) =>
  (placementDistance(found, camera.homography) / camera.project(0, 0, 0).scale) * 170;

describe("detectBoard", () => {
  it.each([
    ["from the front", cameraAt(5, 0), {}],
    ["from the side", cameraAt(40, 90), {}],
    ["from far to the side, tilted", cameraAt(58, -80, { roll: 6 }), {}],
    ["from below in dim, warm light", cameraAt(30, 180), { light: [0.35, 0.27, 0.18] as [number, number, number] }],
    ["small in front of a red wall", cameraAt(25, 45, { distance: 9, aim: { x: 0.8, y: 0.3 } }), { wall: [170, 50, 40] as [number, number, number] }],
  ])("finds the board %s", (_, camera, picture) => {
    const found = detectBoard(drawBoard({ camera, ...picture }))!;
    expect(found.confidence).toBeGreaterThan(0.8);
    expect(errorMm(found.homography, camera)).toBeLessThan(1.5);
    expect(found.quality.inFrame).toBe(true);
  });

  it("finds the board with darts in it", () => {
    const camera = cameraAt(35, 60);
    const darts = [{ tip: { x: 0.02, y: 0.6 } }, { tip: { x: -0.05, y: 0.55 } }, { tip: { x: 0.3, y: -0.4 } }];
    expect(errorMm(detectBoard(drawBoard({ camera, darts }))!.homography, camera)).toBeLessThan(1.5);
  });

  it("does not lock on a picture without a board", () => {
    const empty = drawBoard({ camera: cameraAt(20, 0, { aim: { x: 8, y: 0 } }), noise: 20 });
    expect(detectBoard(empty)?.confidence ?? 0).toBeLessThan(BOARD_LOCK_CONFIDENCE);
    // Half of the board is covered.
    const covered = drawBoard({ camera: cameraAt(20, 0), coveredTo: 0.52 });
    expect(detectBoard(covered)?.confidence ?? 0).toBeLessThan(BOARD_LOCK_CONFIDENCE);
  });

  it("keeps the orientation of the previous picture", () => {
    const camera = cameraAt(30, 60);
    // The board hangs with another segment on top, which the user has corrected before.
    const turned = rotateSegments(camera.homography, 4);
    const moved = cameraAt(36, 70, { roll: 4 });
    const found = detectBoard(drawBoard({ camera: moved }), turned)!;
    expect(placementDistance(found.homography, rotateSegments(moved.homography, 4))).toBeLessThan(0.004);
  });
});

describe("refineBoard", () => {
  const camera = cameraAt(35, 60);
  const frame = drawBoard({ camera });

  it("pulls a roughly placed board onto the rings", () => {
    const h = camera.homography.map((v, i) => (i === 2 || i === 5 ? v + 0.012 : v)) as Homography;
    const refined = refineBoard(frame, h);
    expect(errorMm(refined.homography, camera)).toBeLessThan(1.5);
    expect(refined.confidence).toBeGreaterThan(0.8);
  });

  it("leaves a good placement alone and admits a hopeless one", () => {
    expect(errorMm(refineBoard(frame, camera.homography).homography, camera)).toBeLessThan(1.5);
    const h = camera.homography.map((v, i) => (i === 2 ? v + 0.3 : v)) as Homography;
    expect(refineBoard(frame, h).confidence).toBeLessThan(BOARD_LOCK_CONFIDENCE);
  });
});

describe("cameraPose", () => {
  it.each([[20, 90], [45, -60], [55, 180]])("knows where the camera is (%i° at %i°)", (angle, azimuth) => {
    const { foot, height, viewAngle } = cameraPose(cameraAt(angle, azimuth).homography, 0.75);
    const a = (angle * Math.PI) / 180;
    const z = (azimuth * Math.PI) / 180;
    expect(viewAngle).toBeCloseTo(angle, -0.6);
    expect(foot.x).toBeCloseTo(5.5 * Math.sin(a) * Math.sin(z), 0);
    expect(foot.y).toBeCloseTo(5.5 * Math.sin(a) * Math.cos(z), 0);
    expect(Math.abs(height - 5.5 * Math.cos(a))).toBeLessThan(0.6);
  });
});
