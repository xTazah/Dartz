import type { Lobby, OutMode, Player } from "@/app/utils/types";

export type MatchFormatType = "single" | "legs" | "sets";

export interface MatchFormat {
  type: MatchFormatType;
  /** Legs to win (per set when type is "sets"). */
  legs: number;
  /** Sets to win (only for type "sets"). */
  sets: number;
}

/** Reads the lobby's target sets/legs. Server: sets 0 + legs 0/1 = single leg. */
export function getMatchFormat(lobby: Pick<Lobby, "sets" | "legs">): MatchFormat {
  const legs = Math.max(1, lobby.legs || 1);
  if (lobby.sets > 0) return { type: "sets", sets: lobby.sets, legs };
  if (legs > 1) return { type: "legs", sets: 0, legs };
  return { type: "single", sets: 0, legs: 1 };
}

/** Values for ChangeSetsAndLegs(sets, legs). */
export function toSetsAndLegs(format: MatchFormat): { sets: number; legs: number } {
  switch (format.type) {
    case "sets":
      return { sets: Math.max(1, format.sets), legs: Math.max(1, format.legs) };
    case "legs":
      return { sets: 0, legs: Math.max(2, format.legs) };
    default:
      return { sets: 0, legs: 1 };
  }
}

export function describeFormat(lobby: Pick<Lobby, "sets" | "legs">): string {
  const f = getMatchFormat(lobby);
  if (f.type === "sets") {
    return `First to ${f.sets} set${f.sets === 1 ? "" : "s"} · ${f.legs} leg${f.legs === 1 ? "" : "s"} per set`;
  }
  if (f.type === "legs") return `First to ${f.legs} legs`;
  return "Single leg";
}

/**
 * The match winner: the server's winnerUserId, otherwise whoever reached the
 * target sets / legs. Never guessed from usernames or a zero score (sequence
 * modes keep a target, not a score, in player.score).
 */
export function findMatchWinner(lobby: Lobby): Player | undefined {
  if (lobby.winnerUserId != null) {
    const byId = lobby.players.find((p) => p.user?.id === lobby.winnerUserId);
    if (byId) return byId;
  }
  const format = getMatchFormat(lobby);
  if (format.type === "sets") return lobby.players.find((p) => p.sets >= format.sets);
  return lobby.players.find((p) => p.legs >= format.legs);
}

export const OUT_MODE_LABELS: Record<OutMode, string> = {
  double: "Double out",
  straight: "Straight out",
  master: "Master out",
};

/** A local player throws on the device of the user in controlledByUserId. */
export const isLocalPlayer = (player: Player): boolean => player.controlledByUserId != null;

/** Whether the user with `userId` may enter darts for `player` (never for a bot). */
export const canThrowFor = (player: Player | undefined, userId: number | undefined): boolean =>
  !!player && player.botDifficulty == null && userId != null && (player.user?.id === userId || player.controlledByUserId === userId);

/** Username of the user controlling a local player, if known. */
export function controllerName(lobby: Lobby, player: Player): string | null {
  if (player.controlledByUserId == null) return null;
  const controller = lobby.players.find((p) => p.user?.id === player.controlledByUserId);
  if (controller?.user?.username) return controller.user.username;
  if (lobby.owner?.id === player.controlledByUserId) return lobby.owner.username;
  return null;
}
