import type { Lobby, Player, Throw } from "@/app/utils/types";
import { throwDarts, throwTotal } from "./x01";
import { isSequenceMode, simulateSequenceThrow, SequenceModeKey } from "./sequenceLogic";

/** Live per-player numbers for the in-game scoreboard. */
export interface PlayerLiveStats {
  /** 3-dart average over the match (X01), null before the first turn. */
  average: number | null;
  /** Percentage of darts that hit the target (sequence modes), null before the first turn. */
  hitRate: number | null;
  /** Short label for the player's last turn: "60", "Bust", "2 hits"; null if none. */
  lastTurn: string | null;
  /** Darts thrown in the current leg. */
  dartsThisLeg: number;
}

function sequenceResult(mode: SequenceModeKey, t: Throw) {
  return t.scoreBefore === undefined ? null : simulateSequenceThrow(mode, t.scoreBefore, throwDarts(t));
}

/** Whether a recorded turn won its leg. */
function turnWonLeg(lobby: Lobby, t: Throw): boolean {
  if (t.scoreBefore === undefined) return false;
  const key = lobby.gameMode.key;
  if (isSequenceMode(key)) return !!sequenceResult(key, t)?.completed;
  return !t.isBust && t.scoreBefore - throwTotal(t) === 0;
}

/**
 * Number of the leg being played, derived from the legNumber the server
 * records on each turn: the highest leg seen, or the next one if that leg was
 * already won. Null when the server does not send leg numbers.
 */
export function currentLegNumber(lobby: Lobby): number | null {
  let max = 0;
  for (const p of lobby.players) for (const t of p.throws ?? []) if (t.legNumber && t.legNumber > max) max = t.legNumber;
  if (max === 0) {
    const anyThrows = lobby.players.some((p) => (p.throws?.length ?? 0) > 0);
    const anyLegNumbers = lobby.players.some((p) => p.throws?.some((t) => t.legNumber));
    return anyThrows && !anyLegNumbers ? null : 1;
  }
  const finished = lobby.players.some((p) =>
    (p.throws ?? []).some((t) => t.legNumber === max && turnWonLeg(lobby, t))
  );
  return finished ? max + 1 : max;
}

export function getPlayerLiveStats(lobby: Lobby, player: Player, legNumber = currentLegNumber(lobby)): PlayerLiveStats {
  const throws = player.throws ?? [];
  const key = lobby.gameMode.key;
  const sequence = isSequenceMode(key) ? key : null;

  const legThrows = legNumber == null ? throws : throws.filter((t) => t.legNumber === legNumber);
  const dartsThisLeg = legThrows.length * 3;

  let average: number | null = null;
  let hitRate: number | null = null;
  let lastTurn: string | null = null;
  const last = throws[throws.length - 1];

  if (sequence) {
    let hits = 0;
    let darts = 0;
    for (const t of throws) {
      const r = sequenceResult(sequence, t);
      if (!r) continue;
      hits += r.hits;
      darts += 3;
    }
    hitRate = darts > 0 ? Math.round((hits / darts) * 100) : null;
    if (last) {
      const r = sequenceResult(sequence, last);
      lastTurn = r ? `${r.hits} hit${r.hits === 1 ? "" : "s"}` : null;
    }
  } else if (throws.length > 0) {
    const sum = throws.reduce((acc, t) => acc + throwTotal(t), 0);
    average = Math.round((sum / throws.length) * 10) / 10;
    lastTurn = last.isBust ? "Bust" : String(throwTotal(last));
  }

  return { average, hitRate, lastTurn, dartsThisLeg };
}
