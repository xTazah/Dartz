import { difference, relight } from "./compare";
import { locateDarts } from "./locateDarts";
import { matchNumbers } from "./matchNumbers";
import { cameraPose } from "./pose";
import { rectify } from "./rectify";
import { scoreTip } from "./scoreTip";
import type { BoardView, DetectedDart, Frame, Homography } from "./types";

/** More than three darts are possible when some were left in the board. */
const MOST_DARTS = 6;

export function readDarts(frame: Frame, placed: Homography, empty: BoardView): { darts: DetectedDart[]; view: BoardView } {
  // A phone held at an angle may well have taken another segment for the 20.
  const homography = matchNumbers(frame, placed, empty);
  const view = rectify(frame, homography);
  const pose = cameraPose(homography, frame.height / frame.width);
  const reference = relight(empty, view);
  const changes = difference(view, reference, 2);
  const darts = locateDarts({ view, reference, changes, pose, sameCamera: false }, MOST_DARTS);
  return { darts: darts.map((d) => scoreTip(d, pose)), view };
}
