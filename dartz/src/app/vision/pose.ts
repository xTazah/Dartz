import type { BoardPoint, Homography } from "./types";

/** Where the camera is, in board coordinates (radius of the double ring = 1). */
export interface CameraPose {
  /** Perpendicular projection of the camera on the board plane; darts lean away from it in the straight view. */
  foot: BoardPoint;
  /** Distance of the camera from the board plane. */
  height: number;
  /** Angle between the line of sight to the bull and a straight-on view, in degrees. */
  viewAngle: number;
  /** How far the camera is tilted to the side for the 20 to be on top, in radians. */
  roll: number;
}

/** Focal length of a typical phone or webcam, relative to the longer side of the frame. */
const TYPICAL_FOCAL = 0.78;

/** `aspect` is the frame height divided by its width. */
export function cameraPose(h: Homography, aspect: number): CameraPose {
  // Move the origin to the optical axis.
  const cy = aspect / 2;
  const [a1, a2, a3] = [h[0] - 0.5 * h[6], h[1] - 0.5 * h[7], h[2] - 0.5 * h[8]];
  const [b1, b2, b3] = [h[3] - cy * h[6], h[4] - cy * h[7], h[5] - cy * h[8]];
  const [c1, c2, c3] = [h[6], h[7], h[8]];

  // The two columns are orthogonal and of equal length for the right u = 1/f². Both
  // conditions vanish in a frontal view, so the typical value is mixed in.
  const u0 = 1 / (TYPICAL_FOCAL * Math.max(1, aspect)) ** 2;
  const scale = a1 * a1 + a2 * a2 + b1 * b1 + b2 * b2;
  const p1 = (2 * (a1 * a2 + b1 * b2)) / scale;
  const q1 = (2 * c1 * c2) / scale;
  const p2 = (a1 * a1 + b1 * b1 - a2 * a2 - b2 * b2) / scale;
  const q2 = (c1 * c1 - c2 * c2) / scale;
  const prior = 0.02;
  const u = Math.min(
    u0 * 3,
    Math.max(u0 / 9, (prior * u0 - p1 * q1 - p2 * q2) / (prior + p1 * p1 + p2 * p2))
  );
  const g = Math.sqrt(u);

  // Columns of [r1 r2 t] up to scale.
  const n1 = Math.hypot(a1 * g, b1 * g, c1);
  const n2 = Math.hypot(a2 * g, b2 * g, c2);
  const s = ((n1 + n2) / 2) * Math.sign(c3 || 1);
  const r1 = [(a1 * g) / s, (b1 * g) / s, c1 / s];
  const r2 = [(a2 * g) / s, (b2 * g) / s, c2 / s];
  const t = [(a3 * g) / s, (b3 * g) / s, c3 / s];
  // Camera centre = -Rᵀt.
  const dot = (r: number[]) => r[0] * t[0] + r[1] * t[1] + r[2] * t[2];
  const foot = { x: -dot(r1), y: -dot(r2) };
  const r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
  const height = Math.max(0.5, Math.abs(dot(r3)));
  return {
    foot,
    height,
    viewAngle: (Math.atan2(Math.hypot(foot.x, foot.y), height) * 180) / Math.PI,
    // A camera that is held level has no part of "up" in its x axis, wherever it looks.
    roll: Math.atan2(r2[0], -r2[1]),
  };
}
