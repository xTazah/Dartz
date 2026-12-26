import { PAINT } from "./boardModel";
import { boardScale, fitAtBlur, fitBoard, paletteColour, type Fit } from "./fitBoard";
import { coarseFit, findBoardCandidates } from "./findBoard";
import { rotateSegments } from "./homography";
import { Pyramid } from "./image";
import { cameraPose, type CameraPose } from "./pose";
import { boardQuality, checkEdges } from "./quality";
import type { BoardDetection, Frame, Homography } from "./types";

/** Below this there is nothing worth showing as a board. */
const MIN_CONFIDENCE = 0.25;

function describe(pyramid: Pyramid, fit: Fit): BoardDetection {
  const { agreement, edgeWidth } = checkEdges(pyramid, fit);
  const quality = boardQuality(pyramid, fit.homography, edgeWidth);
  // On other things about a fifth of the edges agrees by chance, on a board with darts in it nine tenths.
  let confidence = coloursMakeSense(fit) ? Math.min(1, Math.max(0, (agreement - 0.25) / 0.6)) : 0;
  // Rings that are only a pixel or two wide cannot be told apart, however well they fit.
  const px = boardScale(fit.homography, pyramid.frame.width) * Math.cos((quality.viewAngle * Math.PI) / 180);
  confidence *= Math.min(1, px / 60);
  if (!quality.inFrame) confidence *= 0.7;
  return { homography: fit.homography, confidence, quality };
}

/** Turned by a single segment everything fits as well, only with black for white and red for green. */
function coloursMakeSense({ palette }: Fit): boolean {
  const [dark, light, red, green] = [PAINT.dark, PAINT.light, PAINT.red, PAINT.green].map((paint) =>
    [0, 1, 2].map((k) => paletteColour(palette, paint, 0, 0, k))
  );
  return light[0] + light[1] > dark[0] + dark[1] && red[0] - red[1] > green[0] - green[1];
}

/** Distance between two placements
/** Distance between two placements of the board, in frame widths, at its rim. */
export function placementDistance(a: Homography, b: Homography): number {
  let worst = 0;
  for (let k = 0; k < 8; k++) {
    const [x, y] = [Math.sin((k * Math.PI) / 4), Math.cos((k * Math.PI) / 4)];
    const [wa, wb] = [a[6] * x + a[7] * y + a[8], b[6] * x + b[7] * y + b[8]];
    worst = Math.max(
      worst,
      Math.hypot(
        (a[0] * x + a[1] * y + a[2]) / wa - (b[0] * x + b[1] * y + b[2]) / wb,
        (a[3] * x + a[4] * y + a[5]) / wa - (b[3] * x + b[4] * y + b[5]) / wb
      )
    );
  }
  return worst;
}

/** The colours repeat every second segment: takes the turn closest to the previous one or to the 20 on top. */
function upright(h: Homography, aspect: number, previous?: Homography): Homography {
  let best = h;
  let least = Infinity;
  const before = previous && cameraPose(previous, aspect);
  for (let k = 0; k < 10; k++) {
    const turned = rotateSegments(h, k * 2);
    const pose = cameraPose(turned, aspect);
    let off = Math.abs(angleBetween(pose.roll, before?.roll ?? 0));
    // Seen from the side the turns look alike; then it matters where the camera was.
    if (before) off += angleOfView(pose, before) / 2;
    if (off < least) [best, least] = [turned, off];
  }
  return best.map((v) => v / best[8]) as Homography;
}

const angleBetween = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Angle between the directions two cameras look at the bull from. */
function angleOfView(a: CameraPose, b: CameraPose): number {
  const dot = a.foot.x * b.foot.x + a.foot.y * b.foot.y + a.height * b.height;
  const lengths = Math.hypot(a.foot.x, a.foot.y, a.height) * Math.hypot(b.foot.x, b.foot.y, b.height);
  return Math.acos(Math.min(1, dot / lengths));
}

/**
 * Whether the board is still exactly where it was: a quick look at how far a
 * coarse fit drifts away. Returns the drift in frame widths.
 */
export function drift(frame: Frame, homography: Homography): number {
  const pyramid = new Pyramid(frame);
  const blur = 0.02;
  const fit = fitAtBlur(pyramid.levelFor(blur * boardScale(homography, frame.width), 2.2), homography, blur, 2);
  return placementDistance(fit.homography, homography);
}

/** The board where it was a moment ago, give or take a centimetre; null when it is not there. */
export function followBoard(frame: Frame, previous: Homography): BoardDetection | null {
  return follow(new Pyramid(frame), previous);
}

function follow(pyramid: Pyramid, previous: Homography): BoardDetection | null {
  const followed = describe(pyramid, fitBoard(pyramid, previous, 0.045));
  return followed.confidence > 0.7 ? followed : null;
}

export function detectBoard(frame: Frame, previous?: Homography): BoardDetection | null {
  const pyramid = new Pyramid(frame);
  const followed = previous && follow(pyramid, previous);
  if (followed) return followed;
  const start = coarseFit(pyramid, findBoardCandidates(pyramid));
  if (!start) return null;
  const found = describe(pyramid, fitBoard(pyramid, start, 0.02));
  if (found.confidence < MIN_CONFIDENCE) return null;
  return { ...found, homography: upright(found.homography, frame.height / frame.width, previous) };
}

/** Pulls a roughly placed board onto the rings, or leaves it alone when that does not help. */
export function refineBoard(frame: Frame, homography: Homography): BoardDetection {
  const pyramid = new Pyramid(frame);
  const placed = withoutMoving(pyramid, homography.map((v) => v / homography[8]) as Homography);
  const moved = withoutMoving(pyramid, fitBoard(pyramid, placed.homography, 0.06).homography);
  return describe(pyramid, moved.residual < placed.residual ? moved : placed);
}

/** Colours and deviation of the board exactly where it was placed. */
function withoutMoving(pyramid: Pyramid, h: Homography): Fit {
  return fitAtBlur(pyramid.levelFor(0.02 * boardScale(h, pyramid.frame.width), 2.2), h, 0.02, 0);
}
