import { describe, expect, it } from "vitest";
import type { Lobby, Player, Throw } from "@/app/utils/types";
import { currentLegNumber, getPlayerLiveStats } from "./playerStats";

const t = (darts: [number, number][], scoreBefore: number, legNumber: number, isBust = false): Throw => ({
  score1: darts[0]?.[0] ?? 0, multiplier1: darts[0]?.[1] ?? 1,
  score2: darts[1]?.[0] ?? 0, multiplier2: darts[1]?.[1] ?? 1,
  score3: darts[2]?.[0] ?? 0, multiplier3: darts[2]?.[1] ?? 1,
  scoreBefore, legNumber, isBust,
});

const player = (id: number, throws: Throw[], score = 501): Player => ({
  user: { id, username: `p${id}`, profilePicture: "", bio: "", memberSince: new Date(), initial: "P" },
  connected: true, score, throws, legs: 0, sets: 0, controlledByUserId: null,
});

const lobby = (key: "501" | "around-the-clock", players: Player[]): Lobby => ({
  id: "X", players, spectators: [], owner: null, gameStatus: 1, currentPlayerIndex: 0,
  gameMode: { key, name: key, Icon: () => null, kind: key === "501" ? "x01" : "sequence" },
  legs: 3, sets: 0, outMode: "double", checkoutDifficulty: "easy",
  checkoutResetAfterThreeDarts: false, checkoutSameSetupForAll: true,
  legStarterIndex: 0, lastTurnUserId: null, winnerUserId: null,
});

describe("currentLegNumber", () => {
  it("is 1 before any turn", () => {
    expect(currentLegNumber(lobby("501", [player(1, [])]))).toBe(1);
  });

  it("moves to the next leg once a leg was won (finishing darts with multiplier 0)", () => {
    const winner = player(1, [t([[20, 3], [20, 3], [20, 3]], 220, 1), t([[20, 2], [0, 0], [0, 0]], 40, 1)]);
    // 220 -> 40, then a one-dart D20 checkout; unused darts come back as 0 x 0
    const l = lobby("501", [winner, player(2, [t([[1, 1]], 501, 1)])]);
    expect(currentLegNumber(l)).toBe(2);
  });

  it("stays on a leg that is still being played", () => {
    const l = lobby("501", [player(1, [t([[20, 1]], 501, 1)]), player(2, [t([[1, 1]], 501, 1)])]);
    expect(currentLegNumber(l)).toBe(1);
  });
});

describe("getPlayerLiveStats", () => {
  it("counts darts in the current leg and averages busts as zero", () => {
    const p = player(1, [
      t([[20, 3], [20, 3], [20, 3]], 501, 1),
      t([[0, 1], [0, 1], [0, 1]], 321, 1, true),
    ]);
    const stats = getPlayerLiveStats(lobby("501", [p]), p);
    expect(stats.dartsThisLeg).toBe(6);
    expect(stats.average).toBe(90);
    expect(stats.lastTurn).toBe("Bust");
  });

  it("reports hits in sequence modes", () => {
    const p = player(1, [t([[1, 1], [2, 1], [5, 1]], 1, 1)], 3);
    const stats = getPlayerLiveStats(lobby("around-the-clock", [p]), p);
    expect(stats.lastTurn).toBe("2 hits");
    expect(stats.hitRate).toBe(67);
    expect(stats.average).toBeNull();
  });
});
