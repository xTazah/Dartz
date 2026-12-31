import { canThrowFor, findMatchWinner, getMatchFormat } from "@/app/gameLogic/matchFormat";
import { formatTargetLabel, isSequenceMode } from "@/app/gameLogic/sequenceLogic";
import type { ActiveLobby } from "@/app/services/gameServer/accessService";
import { findGameMode } from "@/app/utils/constants";
import { countOf } from "@/app/utils/plural";
import { GameStatus, Lobby, Player } from "@/app/utils/types";

export interface LiveScore {
  name: string;
  /** Remaining points, or the current target. */
  value: string;
  throwing: boolean;
}

/** What the live game bar says about a lobby. */
export interface LiveStatus {
  state: "waiting" | "running" | "finished" | "rejoin";
  headline: string;
  detail: string;
  /** Up to two: the user and the best opponent, or the two leading players for spectators. */
  scores: LiveScore[];
  /** The user (or a local player on this device) has to throw. */
  myTurn: boolean;
  /** The user gives up a seat in a running game by leaving. */
  seated: boolean;
}

/** Best first: sets, legs, then who is closer to finishing the leg. */
function byStanding(lobby: Lobby) {
  const ascending = isSequenceMode(lobby.gameMode.key);
  return (a: Player, b: Player) =>
    b.sets - a.sets || b.legs - a.legs || (ascending ? b.score - a.score : a.score - b.score);
}

/** Spectators and local players have no seat of their own to lose. */
export const hasSeat = (lobby: Lobby, meId: number | undefined): boolean =>
  lobby.players.some((p) => p.user?.id === meId && p.controlledByUserId == null);

/** The player this device throws for right now. */
export function myThrower(lobby: Lobby, meId: number | undefined): Player | undefined {
  if (lobby.gameStatus !== GameStatus.Running) return undefined;
  const current = lobby.players[lobby.currentPlayerIndex];
  return canThrowFor(current, meId) ? current : undefined;
}

const nameOf = (player: Player | undefined) => player?.user?.username ?? "Player";

export function describeLobby(lobby: Lobby, meId: number | undefined): LiveStatus {
  const { players, gameMode } = lobby;
  const seated = hasSeat(lobby, meId);
  const base = { scores: [], myTurn: false, seated };

  if (lobby.gameStatus === GameStatus.Waiting) {
    const headline = `Lobby · ${countOf(players.length, "player")}`;
    return { ...base, state: "waiting", headline, detail: gameMode.name };
  }

  if (lobby.gameStatus === GameStatus.Finished) {
    const winner = findMatchWinner(lobby);
    const headline = !winner ? "Game over" : winner.user?.id === meId ? "You won!" : `${nameOf(winner)} won`;
    return { ...base, state: "finished", headline, detail: `Game over · ${gameMode.name}` };
  }

  const current = players[lobby.currentPlayerIndex];
  const thrower = myThrower(lobby, meId);
  const me = players.find((p) => p.user?.id === meId);
  const others = players.filter((p) => p !== me).sort(byStanding(lobby));
  const shown = me ? [me, ...others.slice(0, 1)] : others.slice(0, 2);

  const format = getMatchFormat(lobby);
  const standing =
    format.type === "single" || shown.length < 2
      ? null
      : format.type === "sets"
      ? `Sets ${shown.map((p) => p.sets).join("–")}`
      : `Legs ${shown.map((p) => p.legs).join("–")}`;

  return {
    ...base,
    state: "running",
    headline: !thrower
      ? `${nameOf(current)}'s turn`
      : thrower === me
      ? "Your turn"
      : `Throw for ${nameOf(thrower)}`,
    detail: [gameMode.name, standing].filter(Boolean).join(" · "),
    scores: shown.map((p) => ({
      name: p === me ? "You" : nameOf(p),
      value: isSequenceMode(gameMode.key) ? formatTargetLabel(gameMode.key, p.score) : String(p.score),
      throwing: p === current,
    })),
    myTurn: !!thrower,
  };
}

export const describeRejoinable = (game: ActiveLobby): LiveStatus => ({
  state: "rejoin",
  headline: "Game still running",
  detail: `${findGameMode(game.gameModeKey)?.name ?? game.gameModeKey} · ${game.playerNames.join(", ")}`,
  scores: [],
  myTurn: false,
  seated: true,
});

/** "You 321, ben 280" */
export const scoreLine = (status: LiveStatus): string => status.scores.map((s) => `${s.name} ${s.value}`).join(", ");
