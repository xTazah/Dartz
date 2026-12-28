import { CheckBadgeIcon, ClockIcon, PlayIcon, Square2StackIcon } from "@heroicons/react/24/solid";
import type { GameMode, GameModeKey, OutMode } from "./types";

/**
 * Every game mode the server knows. X01 variants are separate keys on the
 * server ("301" / "501" / "701") but are presented as one mode with a
 * starting-score choice (see MODE_FAMILIES).
 *
 * Index 1 must stay the 501 entry: the navigation's quick-play link reads
 * GAME_MODES[1].key.
 */
export const GAME_MODES: readonly GameMode[] = [
  { key: "around-the-clock", name: "Around the Clock", Icon: ClockIcon, kind: "sequence" },
  { key: "501", name: "501", Icon: PlayIcon, kind: "x01", startScore: 501 },
  { key: "double-training", name: "Double Training", Icon: Square2StackIcon, kind: "sequence" },
  { key: "301", name: "301", Icon: PlayIcon, kind: "x01", startScore: 301 },
  { key: "701", name: "701", Icon: PlayIcon, kind: "x01", startScore: 701 },
  { key: "checkout-training", name: "Checkout Training", Icon: CheckBadgeIcon, kind: "checkout-training" },
];

/** Enforced by the game server (GameHub.MaxPlayersPerLobby). */
export const MAX_LOBBY_PLAYERS = 16;

export const X01_STARTS = [301, 501, 701] as const;

/** A mode as shown to the user: X01 is one entry covering 301/501/701. */
export interface ModeFamily {
  id: "x01" | "around-the-clock" | "double-training" | "checkout-training";
  name: string;
  description: string;
  Icon: GameMode["Icon"];
}

export const MODE_FAMILIES: readonly ModeFamily[] = [
  { id: "x01", name: "X01", description: "301 / 501 / 701 countdown", Icon: PlayIcon },
  { id: "around-the-clock", name: "Around the Clock", description: "Hit 1 to 20, then Bull", Icon: ClockIcon },
  { id: "double-training", name: "Double Training", description: "Hit D1 to D20 in order", Icon: Square2StackIcon },
  { id: "checkout-training", name: "Checkout Training", description: "Practice randomized checkout scores", Icon: CheckBadgeIcon },
];

export const OUT_MODES: readonly { key: OutMode; label: string; description: string }[] = [
  { key: "double", label: "Double out", description: "Finish on a double or Bull" },
  { key: "straight", label: "Straight out", description: "Any dart can finish" },
  { key: "master", label: "Master out", description: "Finish on a double or treble" },
];

export function findGameMode(key: string | null | undefined): GameMode | undefined {
  return GAME_MODES.find((m) => m.key === key);
}

export function isX01Key(key: string): boolean {
  return findGameMode(key)?.kind === "x01";
}

/** Server key for an X01 game with the given starting score. */
export function x01Key(start: number): GameModeKey {
  return (X01_STARTS as readonly number[]).includes(start) ? (String(start) as GameModeKey) : "501";
}

export function modeFamilyOf(mode: GameMode): ModeFamily["id"] {
  return mode.kind === "x01" ? "x01" : (mode.key as ModeFamily["id"]);
}

export const IconsMap: Record<GameModeKey, GameMode["Icon"]> = {
  "301": PlayIcon,
  "501": PlayIcon,
  "701": PlayIcon,
  "double-training": Square2StackIcon,
  "around-the-clock": ClockIcon,
  "checkout-training": CheckBadgeIcon,
};
