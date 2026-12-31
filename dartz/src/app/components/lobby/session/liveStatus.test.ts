import { describe, expect, it } from "vitest";
import { GameModeKey, GameStatus, Lobby, Player } from "@/app/utils/types";
import { describeLobby, describeRejoinable, hasSeat, myThrower, scoreLine } from "./liveStatus";

const player = (id: number, score: number, rest: Partial<Player> = {}): Player => ({
  user: { id, username: `p${id}`, profilePicture: "", bio: "", memberSince: new Date(), initial: "P" },
  connected: true, score, throws: [], legs: 0, sets: 0, controlledByUserId: null, ...rest,
});

const lobby = (players: Player[], rest: Partial<Lobby> = {}, key: GameModeKey = "501"): Lobby => ({
  id: "X", players, spectators: [], owner: null, gameStatus: GameStatus.Running, currentPlayerIndex: 0,
  gameMode: { key, name: key, Icon: () => null, kind: key === "501" ? "x01" : "sequence" },
  legs: 1, sets: 0, outMode: "double", checkoutDifficulty: "easy",
  checkoutResetAfterThreeDarts: false, checkoutSameSetupForAll: true,
  legStarterIndex: 0, lastTurnUserId: null, winnerUserId: null, ...rest,
});

describe("describeLobby", () => {
  it("shows the user first and whose turn it is", () => {
    const l = lobby([player(1, 280), player(2, 321)]);
    expect(describeLobby(l, 2)).toMatchObject({ state: "running", headline: "p1's turn", myTurn: false, seated: true });
    expect(scoreLine(describeLobby(l, 2))).toBe("You 321, p1 280");
    expect(describeLobby(l, 1)).toMatchObject({ headline: "Your turn", myTurn: true });
  });

  it("picks the best opponent: legs before points", () => {
    const l = lobby([player(1, 501), player(2, 40), player(3, 400, { legs: 1 })], { legs: 3 });
    expect(describeLobby(l, 1).scores.map((s) => s.name)).toEqual(["You", "p3"]);
    expect(describeLobby(l, 1).detail).toBe("501 · Legs 0–1");
  });

  it("counts targets upwards in sequence modes", () => {
    const l = lobby([player(1, 3), player(2, 7), player(3, 25)], {}, "around-the-clock");
    expect(scoreLine(describeLobby(l, 1))).toBe("You 3, p3 Bull");
  });

  it("highlights the turn of a local player on this device", () => {
    const l = lobby([player(1, 501), player(2, 501, { controlledByUserId: 1 })], { currentPlayerIndex: 1 });
    expect(describeLobby(l, 1)).toMatchObject({ headline: "Throw for p2", myTurn: true });
    expect(hasSeat(l, 2)).toBe(false);
  });

  it("shows spectators the two leading players", () => {
    const l = lobby([player(1, 300), player(2, 100), player(3, 200)]);
    expect(describeLobby(l, 9)).toMatchObject({ seated: false, myTurn: false });
    expect(describeLobby(l, 9).scores.map((s) => s.name)).toEqual(["p2", "p3"]);
  });

  it("describes waiting and finished lobbies", () => {
    const players = [player(1, 0), player(2, 20)];
    expect(describeLobby(lobby(players, { gameStatus: GameStatus.Waiting }), 1).headline).toBe("Lobby · 2 players");
    const finished = lobby(players, { gameStatus: GameStatus.Finished, winnerUserId: 1 });
    expect(describeLobby(finished, 1)).toMatchObject({ headline: "You won!", myTurn: false });
    expect(describeLobby(finished, 2).headline).toBe("p1 won");
    expect(myThrower(finished, 1)).toBeUndefined();
  });
});

it("describes a game to rejoin", () => {
  const game = { id: "X", gameModeKey: "301", playerNames: ["anna", "ben"], status: 1 };
  expect(describeRejoinable(game)).toMatchObject({ state: "rejoin", detail: "301 · anna, ben", seated: true });
});
