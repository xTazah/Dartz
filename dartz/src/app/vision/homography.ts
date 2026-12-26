import type { BoardPoint, Homography, ImagePoint } from "./types";

type Point = { x: number; y: number };

export function applyHomography(h: Homography, { x, y }: Point): Point {
  const w = h[6] * x + h[7] * y + h[8];
  return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w };
}

export function invertHomography(h: Homography): Homography {
  const [a, b, c, d, e, f, g, i, j] = h;
  const A = e * j - f * i;
  const B = f * g - d * j;
  const C = d * i - e * g;
  const det = a * A + b * B + c * C;
  return [A, c * i - b * j, b * f - c * e, B, a * j - c * g, c * d - a * f, C, b * g - a * i, a * e - b * d].map(
    (v) => v / det
  ) as Homography;
}

/** The homography that maps four points onto four others; null when they are degenerate. */
export function homographyFromPoints(from: Point[], to: Point[]): Homography | null {
  const rows: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i];
    const { x: u, y: v } = to[i];
    rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let col = 0; col < 8; col++) {
    let pivot = col;
    for (let r = col + 1; r < 8; r++) if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
    if (Math.abs(rows[pivot][col]) < 1e-10) return null;
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    for (let r = 0; r < 8; r++) {
      if (r === col) continue;
      const factor = rows[r][col] / rows[col][col];
      for (let c = col; c < 9; c++) rows[r][c] -= factor * rows[col][c];
    }
  }
  return [...rows.map((row, i) => row[8] / row[i]), 1] as Homography;
}

/** Board positions of the four handles in the manual alignment: outer double edge at 20, 6, 3 and 11. */
export const HANDLE_POINTS: BoardPoint[] = [
  { x: 0, y: 1 },
  { x: 1, y: 0 },
  { x: 0, y: -1 },
  { x: -1, y: 0 },
];

export const boardToImage = (h: Homography, p: BoardPoint): ImagePoint => applyHomography(h, p);

/** Turns the board by whole segments (positive = clockwise), for when the 20 was assumed in the wrong place. */
export function rotateSegments(h: Homography, segments: number): Homography {
  const a = (-segments * Math.PI) / 10;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  // h * R, where R turns board coordinates by the angle a.
  return [
    h[0] * cos + h[1] * sin, -h[0] * sin + h[1] * cos, h[2],
    h[3] * cos + h[4] * sin, -h[3] * sin + h[4] * cos, h[5],
    h[6] * cos + h[7] * sin, -h[6] * sin + h[7] * cos, h[8],
  ];
}
