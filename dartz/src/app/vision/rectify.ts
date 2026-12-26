import { VIEW_EXTENT, VIEW_SIZE } from "./board";
import type { BoardView, Frame, Homography } from "./types";

/** The board as if photographed straight from the front. Parts outside the frame stay transparent. */
export function rectify({ data, width, height }: Frame, h: Homography): BoardView {
  const size = VIEW_SIZE;
  const out = new Uint8ClampedArray(size * size * 4);
  const step = (2 * VIEW_EXTENT) / size;
  for (let row = 0, o = 0; row < size; row++) {
    const y = VIEW_EXTENT - (row + 0.5) * step;
    let u = (h[0] * (step / 2 - VIEW_EXTENT) + h[1] * y + h[2]) * width;
    let v = (h[3] * (step / 2 - VIEW_EXTENT) + h[4] * y + h[5]) * width;
    let w = h[6] * (step / 2 - VIEW_EXTENT) + h[7] * y + h[8];
    for (let col = 0; col < size; col++, o += 4, u += h[0] * step * width, v += h[3] * step * width, w += h[6] * step) {
      const x = u / w - 0.5;
      const z = v / w - 0.5;
      if (!(x >= 0 && z >= 0 && x < width - 1 && z < height - 1)) continue;
      const ix = x | 0;
      const iy = z | 0;
      const fx = x - ix;
      const fy = z - iy;
      const a = (1 - fx) * (1 - fy);
      const b = fx * (1 - fy);
      const c = (1 - fx) * fy;
      const d = fx * fy;
      const i = (iy * width + ix) * 4;
      const j = i + width * 4;
      out[o] = data[i] * a + data[i + 4] * b + data[j] * c + data[j + 4] * d;
      out[o + 1] = data[i + 1] * a + data[i + 5] * b + data[j + 1] * c + data[j + 5] * d;
      out[o + 2] = data[i + 2] * a + data[i + 6] * b + data[j + 2] * c + data[j + 6] * d;
      out[o + 3] = 255;
    }
  }
  return { data: out, size };
}
