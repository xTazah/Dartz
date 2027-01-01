import { hitAt, segmentCentre } from "@/app/vision/board";
import type { BoardPoint, DetectedDart, Hit } from "@/app/vision/types";
import type { CameraEvent } from "@/app/utils/types";

/** A dart as the camera saw it, or as it was placed on the photo by hand. */
export interface CameraDart {
  hit: Hit;
  position: BoardPoint;
  alternatives: Hit[];
  /** How sure the camera is, 0..1. */
  confidence: number;
}

/** Below this a dart is worth a second look; practically everything above it is right. */
const CLEAR = 0.95;
/** Below this it is wrong so often that no turn is confirmed without the player. */
const TRUSTED = 0.8;

export const isDoubtful = (d: Pick<CameraDart, "alternatives" | "confidence">) =>
  d.confidence < CLEAR && d.alternatives.length > 0;
export const isTrusted = (d: Pick<CameraDart, "confidence">) => d.confidence >= TRUSTED;

export const sameHit = (a: Hit, b: Hit) => a.score === b.score && a.multiplier === b.multiplier;

export const fromDetection = ({ score, multiplier, position, alternatives, confidence }: DetectedDart): CameraDart => ({
  hit: { score, multiplier },
  position,
  alternatives,
  confidence,
});

/** Seen by a camera on another device. */
export const fromReport = ({ x, y, ...dart }: Omit<CameraEvent, "seq" | "turn" | "type">): CameraDart =>
  fromDetection({ ...(dart as Omit<DetectedDart, "position">), position: { x, y } });

/** Placed by hand, so there is no doubt about it. */
export const placedAt = (position: BoardPoint): CameraDart => ({
  hit: hitAt(position),
  position,
  alternatives: [],
  confidence: 1,
});

const SEARCH_STEP = 0.005;
const SEARCH_RADIUS = 0.2;

/** Moves a dart into the segment it should have been, as little as possible. */
export function correctedTo(hit: Hit, from: BoardPoint): CameraDart {
  for (let r = SEARCH_STEP; r <= SEARCH_RADIUS; r += SEARCH_STEP) {
    for (let i = 0; i < 32; i++) {
      const angle = (i * Math.PI) / 16;
      const position = { x: from.x + r * Math.cos(angle), y: from.y + r * Math.sin(angle) };
      if (sameHit(hitAt(position), hit)) return { hit, position, alternatives: [], confidence: 1 };
    }
  }
  return { hit, position: segmentCentre(hit), alternatives: [], confidence: 1 };
}
