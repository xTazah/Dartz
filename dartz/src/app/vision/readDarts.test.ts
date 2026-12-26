import { describe, expect, it } from "vitest";
import { hitAt } from "./board";
import { rotateSegments } from "./homography";
import { readDarts } from "./readDarts";
import { rectify } from "./rectify";
import { cameraAt, drawBoard, type SyntheticDart } from "./syntheticBoard";

const home = cameraAt(30, 70);
const empty = rectify(drawBoard({ camera: home }), home.homography);
const label = ({ score, multiplier }: { score: number; multiplier: number }) => `${multiplier}x${score}`;

function read(darts: SyntheticDart[], camera = cameraAt(38, 55, { roll: 5, distance: 5 }), light: [number, number, number] = [0.8, 0.75, 0.65]) {
  return readDarts(drawBoard({ camera, darts, light, seed: 5 }), camera.homography, empty).darts;
}

describe("readDarts", () => {
  it("sees nothing in an empty board, also in other light and from elsewhere", () => {
    expect(read([])).toEqual([]);
    expect(read([], cameraAt(20, 200), [1.1, 1, 0.8])).toEqual([]);
  });

  it("reads three darts from another place and in other light", () => {
    const tips = [{ x: 0.02, y: 0.6 }, { x: -0.62, y: -0.35 }, { x: 0.45, y: -0.55 }];
    const found = read(tips.map((tip) => ({ tip })));
    expect(found.map(label).sort()).toEqual(tips.map((t) => label(hitAt(t))).sort());
    for (const tip of tips) {
      const off = Math.min(...found.map((d) => Math.hypot(d.position.x - tip.x, d.position.y - tip.y)));
      expect(off * 170).toBeLessThan(2.5);
    }
  });

  it("reads the right numbers when the board was placed a few segments off", () => {
    const camera = cameraAt(45, 60, { roll: 12 });
    const tip = { x: 0.45, y: -0.55 };
    const picture = drawBoard({ camera, darts: [{ tip }] });
    const { darts } = readDarts(picture, rotateSegments(camera.homography, 2), empty);
    expect(darts.map(label)).toEqual([label(hitAt(tip))]);
  });

  it("offers the neighbour when the tip is close to a wire", () => {
    const [clear] = read([{ tip: { x: 0, y: 0.78 } }]);
    expect(clear.confidence).toBeGreaterThan(0.85);
    expect(clear.alternatives).toEqual([]);
    const [close] = read([{ tip: { x: 0, y: 0.633 } }]);
    expect(close.confidence).toBeLessThan(0.9);
    expect([close, ...close.alternatives].map(label)).toEqual(expect.arrayContaining(["3x20", "1x20"]));
  });
});
