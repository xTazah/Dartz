import { VIEW_EXTENT } from "./board";
import { rotateSegments } from "./homography";
import { Pyramid, sampleRgb } from "./image";
import { boardScale } from "./fitBoard";
import type { BoardView, Frame, Homography } from "./types";

/** Where the numbers are. */
const RADII = [1.1, 1.14, 1.18, 1.22, 1.26];
const ANGLES = 360;
/** How much better another turn has to match before it is believed. */
const CLEAR_LEAD = 0.15;

/**
 * The sectors look the same every 36 degrees, the numbers do not: turns the
 * board so that its numbers are where they are in the picture of the empty one.
 */
export function matchNumbers(frame: Frame, homography: Homography, empty: BoardView): Homography {
  const wanted = read(new Pyramid({ data: empty.data, width: empty.size, height: empty.size }).level(1), [
    1 / (2 * VIEW_EXTENT), 0, 0.5, 0, -1 / (2 * VIEW_EXTENT), 0.5, 0, 0, 1,
  ]);
  const image = new Pyramid(frame).levelFor(boardScale(homography, frame.width), 120);
  const matches = Array.from({ length: 10 }, (_, k) => {
    const turned = rotateSegments(homography, 2 * k);
    return { turned, match: correlation(read(image, turned), wanted) };
  });
  const best = matches.reduce((a, b) => (b.match > a.match ? b : a));
  if (best.match < matches[0].match + CLEAR_LEAD) return homography;
  return best.turned.map((v) => v / best.turned[8]) as Homography;
}

/** Brightness of the number ring, NaN where it cannot be seen. */
function read(image: Frame, h: Homography): Float32Array {
  const out = new Float32Array(RADII.length * ANGLES).fill(NaN);
  const rgb = new Float32Array(3);
  RADII.forEach((r, j) => {
    for (let i = 0; i < ANGLES; i++) {
      const x = r * Math.sin((i * 2 * Math.PI) / ANGLES);
      const y = r * Math.cos((i * 2 * Math.PI) / ANGLES);
      const w = h[6] * x + h[7] * y + h[8];
      if (!sampleRgb(image, (h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w, rgb, 0)) continue;
      out[j * ANGLES + i] = rgb[0] + rgb[1] + rgb[2];
    }
  });
  return out;
}

function correlation(a: Float32Array, b: Float32Array): number {
  let [n, sa, sb, saa, sbb, sab] = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < a.length; i++) {
    if (Number.isNaN(a[i]) || Number.isNaN(b[i])) continue;
    n++;
    sa += a[i];
    sb += b[i];
    saa += a[i] * a[i];
    sbb += b[i] * b[i];
    sab += a[i] * b[i];
  }
  if (n < a.length / 4) return 0;
  const spread = Math.sqrt((saa - (sa * sa) / n) * (sbb - (sb * sb) / n));
  return spread > 0 ? (sab - (sa * sb) / n) / spread : 0;
}
