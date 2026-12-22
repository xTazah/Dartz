import { describe, expect, it } from "vitest";
import { mapServerLobbyToLobby } from "../handlers/lobbyHandler";
import { botLabel, hasBots, isBot, toBotDifficulty } from "./bots";
import { canThrowFor, isLocalPlayer } from "./matchFormat";

const serverPlayer = (userId: number, extra = {}) => ({
  userId, username: `p${userId}`, initial: "P", dartColor: "#000000ff", connected: true,
  score: 501, throws: [], legs: 0, sets: 0, controlledByUserId: null, botDifficulty: null, ...extra,
});

const lobby = mapServerLobbyToLobby({
  id: "BOTS", ownerUserId: 1, ownerUsername: "p1", gameStatus: 2, currentPlayerIndex: 1, gameModeKey: "501",
  targetLegs: 1, targetSets: 0, outMode: "double", legStarterIndex: 0, spectators: [],
  players: [serverPlayer(1), serverPlayer(-1, { botDifficulty: "hard" })],
  winnerUserId: -1, lastTurnUserId: 1,
});
const [human, bot] = lobby.players;

describe("bots in the lobby mapping", () => {
  it("keeps negative bot ids and the difficulty", () => {
    expect(lobby.winnerUserId).toBe(-1);
    expect(bot.user?.id).toBe(-1);
    expect(bot.botDifficulty).toBe("hard");
    expect(human.botDifficulty).toBeNull();
    expect(hasBots(lobby)).toBe(true);
    expect(hasBots({ players: [human] })).toBe(false);
  });

  it("still maps a missing winner to null", () => {
    for (const winnerUserId of [null, undefined, 0]) {
      expect(mapServerLobbyToLobby({ players: [], winnerUserId }).winnerUserId).toBeNull();
    }
  });
});

describe("bot players", () => {
  it("can't be controlled by anyone", () => {
    expect(isLocalPlayer(bot)).toBe(false);
    expect(canThrowFor(bot, 1)).toBe(false);
    expect(canThrowFor(bot, -1)).toBe(false);
    expect(canThrowFor({ ...bot, controlledByUserId: 1 }, 1)).toBe(false);
    expect(canThrowFor(human, 1)).toBe(true);
  });

  it("are labelled with their difficulty", () => {
    expect(isBot(bot)).toBe(true);
    expect(isBot(human)).toBe(false);
    expect(botLabel(bot)).toBe("Bot · Hard");
    expect(toBotDifficulty("godlike")).toBeNull();
  });
});
