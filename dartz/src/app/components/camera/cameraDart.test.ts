import { describe, expect, it } from "vitest";
import { hitAt, RING, segmentCentre, toDartCoordinates } from "@/app/vision/board";
import { applyHomography, homographyFromPoints, HANDLE_POINTS, invertHomography, rotateSegments } from "@/app/vision/homography";
import { DARTBOARD_SEGMENTS } from "@/app/utils/dartboardSegments";
import type { Hit } from "@/app/vision/types";
import { correctedTo, sameHit } from "./cameraDart";

const HITS: Hit[] = [
  ...Array.from({ length: 20 }, (_, i) => ([1, 2, 3] as const).map((multiplier) => ({ score: i + 1, multiplier }))).flat(),
  { score: 25, multiplier: 1 },
  { score: 25, multiplier: 2 },
  { score: 0, multiplier: 1 },
];

describe("board geometry", () => {
  it("finds every segment at its centre", () => {
    for (const hit of HITS) expect(hitAt(segmentCentre(hit))).toEqual(hit);
  });

  it("puts the 20 at the top, the 6 right, the 3 at the bottom and the 11 left", () => {
    const scores = [[0, 0.8], [0.8, 0], [0, -0.8], [-0.8, 0]].map(([x, y]) => hitAt({ x, y }).score);
    expect(scores).toEqual([20, 6, 3, 11]);
  });

  it("draws a dart in the same segment of the 3D board", () => {
    for (const hit of HITS.filter((h) => h.score > 0)) {
      const drawn = toDartCoordinates(segmentCentre(hit));
      // Undo the placement of the segments in InteractiveDartboard.
      const x = (drawn.x + 0.01) / 2.2;
      const y = (drawn.y - 0.08) / 2.2;
      const r = Math.hypot(x, y);
      const angle = Math.atan2(y, x);
      const inSector = (s: { angleStart: number; angleEnd: number }) =>
        Math.cos(angle - (s.angleStart + s.angleEnd) / 2) > Math.cos((s.angleEnd - s.angleStart) / 2);
      const segment = DARTBOARD_SEGMENTS.find(
        (s) => r >= s.radiusInner && r <= s.radiusOuter && (s.score === 25 || inSector(s))
      );
      expect({ score: segment?.score, multiplier: segment?.multiplier }).toEqual(hit);
    }
  });
});

describe("correctedTo", () => {
  it("moves a dart just across the wire", () => {
    const from = { x: 0, y: RING.trebleInner - 0.01 };
    const { position, hit } = correctedTo({ score: 20, multiplier: 3 }, from);
    expect(hit).toEqual({ score: 20, multiplier: 3 });
    expect(sameHit(hitAt(position), hit)).toBe(true);
    expect(Math.hypot(position.x - from.x, position.y - from.y)).toBeLessThan(0.02);
  });

  it("uses the middle of a segment that is far away", () => {
    expect(correctedTo({ score: 3, multiplier: 2 }, { x: 0, y: 0.6 }).position).toEqual(segmentCentre({ score: 3, multiplier: 2 }));
  });
});

describe("homography", () => {
  const image = [
    { x: 0.52, y: 0.1 },
    { x: 0.75, y: 0.33 },
    { x: 0.5, y: 0.55 },
    { x: 0.3, y: 0.3 },
  ];
  const h = homographyFromPoints(HANDLE_POINTS, image)!;

  it("goes through its four points and back", () => {
    HANDLE_POINTS.forEach((p, i) => {
      const q = applyHomography(h, p);
      expect(q.x).toBeCloseTo(image[i].x);
      expect(q.y).toBeCloseTo(image[i].y);
      const back = applyHomography(invertHomography(h), q);
      expect(back.x).toBeCloseTo(p.x);
      expect(back.y).toBeCloseTo(p.y);
    });
  });

  it("turns the board by whole segments", () => {
    // Five segments clockwise: the 20 is now where the 6 was.
    const top = applyHomography(rotateSegments(h, 5), { x: 0, y: 1 });
    expect(top.x).toBeCloseTo(image[1].x);
    expect(top.y).toBeCloseTo(image[1].y);
  });

  it("rejects points on one line", () => {
    expect(homographyFromPoints(HANDLE_POINTS, [0, 1, 2, 3].map((x) => ({ x, y: x })))).toBeNull();
  });
});
