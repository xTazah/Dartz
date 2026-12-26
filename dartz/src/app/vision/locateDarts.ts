import { VIEW_EXTENT } from "./board";
import type { Difference } from "./compare";
import { alongDart, findStreaks, gatherEvidence, type Streak } from "./findDarts";
import type { CameraPose } from "./pose";
import { refineTip } from "./refineTip";
import type { BoardPoint, BoardView } from "./types";

/** Tips closer than this (3.5 mm) belong to the same dart. */
const SAME_TIP = 0.02;
const LEAST_CLARITY = 0.05;
const CLARITY_WEIGHT = 0.4;
const LEAST_TRUST = 0.76;
const LEAST_GAIN = 0.06;
/** What is on top of another dart has to look this much like a dart. */
const CLEAR_SCORE = 0.6;
const FLIGHT_RADIUS = 0.11;
/** A streak that is mostly just darker than the board is a shadow. */
const MOST_SHADE = 0.5;

export interface LocatedDart {
  streak: Streak;
  tip: BoardPoint;
  /** The point itself was not visible, only the barrel. */
  hidden: boolean;
}

interface Scene {
  view: BoardView;
  /** The board without the darts that are looked for, in the light of the view. */
  reference: BoardView;
  /** What to look at: usually the difference between the two. */
  changes: Difference;
  pose: CameraPose;
  /** Both pictures were taken from the same place. */
  sameCamera: boolean;
}

/** Finds the darts and their exact tips, the clearest first. */
export function locateDarts({ view, reference, changes, pose, sameCamera }: Scene, most: number): LocatedDart[] {
  const found: LocatedDart[] = [];
  for (const streak of findStreaks(gatherEvidence(changes), pose, most)) {
    if (streak.gain < LEAST_GAIN || shadeOf(changes, streak, pose) > MOST_SHADE) continue;
    const refined = refineTip(view, reference, streak, pose, sameCamera);
    if (!refined || refined.clarity < LEAST_CLARITY) continue;
    // A dart that is only seen in part needs a clear point to be believed.
    if (streak.score + CLARITY_WEIGHT * refined.clarity < LEAST_TRUST) continue;
    const { tip, hidden } = refined;
    if (streak.score < CLEAR_SCORE && found.some((d) => isOnDart(tip, d.streak, pose))) continue;
    if (found.some((d) => Math.hypot(d.tip.x - tip.x, d.tip.y - tip.y) < SAME_TIP)) continue;
    found.push({ streak, tip, hidden });
  }
  return found;
}

/** Whether a dart covers this place, whose flight may look like the start of another one. */
function isOnDart(place: BoardPoint, dart: Streak, pose: CameraPose): boolean {
  for (let s = 0.2; s < 0.9; s += 0.05) {
    const p = alongDart(dart, s, pose);
    // What is closer to the camera covers more of the board, even more so at a slant.
    const radius = (FLIGHT_RADIUS * pose.height) / (pose.height - s) / Math.cos((pose.viewAngle * Math.PI) / 180);
    if (Math.hypot(p.x - place.x, p.y - place.y) < radius) return true;
  }
  return false;
}

/** Share of the changed pixels along a dart that are only darker. */
function shadeOf({ size, strength, shade }: Difference, streak: Streak, pose: CameraPose): number {
  const scale = size / (2 * VIEW_EXTENT);
  let changed = 0;
  let shaded = 0;
  for (let s = 0.02; s < 0.9; s += 0.01) {
    const p = alongDart(streak, s, pose);
    const x = Math.round(p.x * scale + size / 2);
    const y = Math.round(size / 2 - p.y * scale);
    if (x < 1 || y < 1 || x >= size - 1 || y >= size - 1) continue;
    const i = y * size + x;
    for (const j of [i, i - 1, i + 1, i - size, i + size]) {
      if (strength[j] <= 12) continue;
      changed++;
      shaded += shade[j];
    }
  }
  return changed ? shaded / changed : 0;
}
