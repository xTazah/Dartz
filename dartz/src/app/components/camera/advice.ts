import { BOARD_LOCK_CONFIDENCE } from "@/app/vision/board";
import type { BoardDetection } from "@/app/vision/types";

export interface Advice {
  /** Good enough to be used. */
  ok: boolean;
  text: string;
}

/** The one thing that helps most right now. Order matters: nothing else can be judged before the board is found. */
export function boardAdvice(detection: BoardDetection | null): Advice {
  if (!detection) return { ok: false, text: "Point the camera at the board" };
  const { quality, confidence } = detection;
  if (!quality.inFrame) return { ok: false, text: "Show the whole board" };
  if (quality.size < 0.35) return { ok: false, text: "Move closer" };
  if (quality.brightness < 0.12) return { ok: false, text: "Too dark, turn on more light" };
  if (quality.viewAngle > 62) return { ok: false, text: "Move further to the front" };
  if (confidence < BOARD_LOCK_CONFIDENCE) return { ok: false, text: "Hold still" };
  if (quality.glare > 0.12) return { ok: true, text: "Light is reflecting off the board" };
  if (quality.viewAngle < 15) return { ok: true, text: "A little from the side works better" };
  if (quality.sharpness < 0.25) return { ok: true, text: "A bit blurry, wipe the lens?" };
  return { ok: true, text: "Board found" };
}

export interface Check {
  label: string;
  state: "good" | "warn" | "open";
}

/** The three things a good camera position needs, for the checklist in the guide. */
export function positionChecks(detection: BoardDetection | null): Check[] {
  const q = detection?.quality;
  const found = !!detection && detection.confidence >= BOARD_LOCK_CONFIDENCE && detection.quality.inFrame;
  const check = (label: string, good: boolean): Check => ({ label, state: !found ? "open" : good ? "good" : "warn" });
  return [
    { label: "Board", state: found ? "good" : "open" },
    check("Size", !!q && q.size >= 0.35),
    check("Angle", !!q && q.viewAngle >= 15 && q.viewAngle <= 62),
    check("Light", !!q && q.brightness >= 0.12 && q.glare <= 0.12),
  ];
}
