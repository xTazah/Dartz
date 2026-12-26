import { Lobby, Multiplier, Throw } from "@/app/utils/types";
import {
  DartCoordinates,
  findSegmentByScore,
  getRandomPositionInSegment,
} from "@/app/utils/dartCoordinates";
import { DARTBOARD_SEGMENTS } from "@/app/utils/dartboardSegments";
import { segmentCentre, toDartCoordinates } from "@/app/vision/board";
import type { CameraDart } from "@/app/components/camera/cameraDart";

/** One dart of the turn being entered. Board and number pad share this model. */
export interface TurnDart {
  id: string;
  /** 0 = miss, 1-20, 25 = bull. */
  score: number;
  multiplier: Multiplier;
  /** Where the dart is drawn on the 3D board (random inside the segment for number-pad entry). */
  coordinates: DartCoordinates;
  /** Only for darts read by the camera or placed on its photo. */
  camera?: Pick<CameraDart, "position" | "alternatives" | "confidence">;
}

/** A dart of the turn thrown on another device. */
export type SeenDart = Omit<TurnDart, "id">;

export const MAX_DARTS = 3;

/** Changes whenever a turn is submitted, undone or skipped. */
export const turnKeyOf = (lobby: Pick<Lobby, "players" | "currentPlayerIndex">): string => {
  const turns = lobby.players.reduce((n, p) => n + (p.throws?.length ?? 0), 0);
  return `${lobby.currentPlayerIndex}:${lobby.players[lobby.currentPlayerIndex]?.user?.id}:${turns}`;
};

let nextId = 0;

/** Normalises a dart (miss is always single, no treble bull) and gives it board coordinates. */
export function makeDart(score: number, multiplier: Multiplier, coordinates?: DartCoordinates): TurnDart | null {
  if (!Number.isInteger(score) || score < 0 || (score > 20 && score !== 25)) return null;
  if (score === 25 && multiplier === Multiplier.Tripple) return null;
  const m = score === 0 ? Multiplier.Single : multiplier;
  let coords = coordinates;
  if (!coords) {
    const segment = findSegmentByScore(score, m, DARTBOARD_SEGMENTS);
    coords = segment ? getRandomPositionInSegment(segment, 2) : { x: 0, y: 0, z: 0 };
  }
  nextId += 1;
  return { id: `dart-${Date.now()}-${nextId}`, score, multiplier: m, coordinates: coords };
}

export function fromCameraDart({ hit, position, alternatives, confidence }: CameraDart): TurnDart | null {
  const dart = makeDart(hit.score, hit.multiplier, toDartCoordinates(position));
  return dart && { ...dart, camera: { position, alternatives, confidence } };
}

/** Darts entered another way are shown in the middle of their segment. */
export function toCameraDart({ score, multiplier, camera }: TurnDart): CameraDart {
  const hit = { score, multiplier };
  return { hit, ...(camera ?? { position: segmentCentre(hit), alternatives: [], confidence: 1 }) };
}

/** Payload for SubmitThrow: unused darts are sent as score 0, multiplier 1. */
export function toThrow(darts: Pick<TurnDart, "score" | "multiplier">[]): Throw {
  const d = (i: number) => darts[i] ?? { score: 0, multiplier: Multiplier.Single };
  return {
    score1: d(0).score, multiplier1: d(0).multiplier,
    score2: d(1).score, multiplier2: d(1).multiplier,
    score3: d(2).score, multiplier3: d(2).multiplier,
  };
}

/** Darts notation: "T20", "D16", "Bull", "25", "7", "Miss". */
export function dartLabel(score: number, multiplier: number): string {
  if (score === 0) return "Miss";
  if (score === 25) return multiplier === 2 ? "Bull" : "25";
  if (multiplier === 3) return `T${score}`;
  if (multiplier === 2) return `D${score}`;
  return String(score);
}

/** Long form for screen readers: "treble 20", "double bull". */
export function dartSpokenLabel(score: number, multiplier: number): string {
  if (score === 0) return "miss";
  const name = score === 25 ? "bull" : String(score);
  if (multiplier === 3) return `treble ${name}`;
  if (multiplier === 2) return score === 25 ? "bullseye" : `double ${name}`;
  return score === 25 ? "outer bull" : name;
}
