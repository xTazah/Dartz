import { beforeEach, describe, expect, it, vi } from "vitest";
import { GameStatus, Multiplier, User } from "./types";

const hub = vi.hoisted(() => ({
  joinLobby: vi.fn(),
  createLobby: vi.fn(),
  disconnectFromLobby: vi.fn(async () => {}),
  leaveLobby: vi.fn(async () => {}),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("../services/gameServer/lobbyService", () => hub);
vi.mock("../services/gameServer/accessService", () => ({
  getActiveLobby: vi.fn(async () => null),
  isPasswordRequired: (e: Error) => e.message === "locked",
}));

import * as session from "./lobbySessionStore";

const anna = { id: 1, username: "anna", initial: "A", profilePicture: "" } as User;
// The default design, so that nothing has to be sent after joining.
const serverPlayer = (userId: number, turns = 0) => ({
  userId, username: `p${userId}`, dartColor: "#C0C0C0", dartMaterial: "metal", throws: Array(turns).fill({}),
});
const server = (id: string, rest = {}) => ({
  id, gameModeKey: "501", gameStatus: GameStatus.Running, currentPlayerIndex: 0,
  players: [serverPlayer(1), serverPlayer(2)], ...rest,
});
const T20 = { id: "d", score: 20, multiplier: Multiplier.Tripple, coordinates: { x: 0, y: 0, z: 0 } };
const get = session.useLobbySession.getState;

beforeEach(() => {
  session.resetLobbySession(false);
  vi.clearAllMocks();
  hub.joinLobby.mockImplementation(async (id: string) => server(id.toUpperCase()));
});

describe("entering", () => {
  it("joins once and keeps the server's id", async () => {
    await Promise.all([session.enterLobby("abc", anna), session.enterLobby("ABC", anna)]);
    await session.enterLobby("abc", anna);
    expect(hub.joinLobby).toHaveBeenCalledTimes(1);
    expect(get()).toMatchObject({ status: "joined", lobbyId: "ABC" });
  });

  it("disconnects from the previous lobby and ignores what still arrives for it", async () => {
    await session.enterLobby("A", anna);
    const slow = session.enterLobby("B", anna);
    await session.enterLobby("C", anna);
    await slow;
    session.handleLobbyUpdate(server("A"));
    expect(hub.disconnectFromLobby.mock.calls).toEqual([["A", 1], ["B", 1]]);
    expect(get().lobby?.id).toBe("C");
  });

  it("waits for the password, or closes when the lobby is gone", async () => {
    hub.joinLobby.mockRejectedValueOnce(new Error("locked"));
    await session.enterLobby("A", anna);
    expect(get().status).toBe("locked");
    hub.joinLobby.mockResolvedValueOnce(null);
    await session.enterLobby("B", anna);
    expect(get()).toMatchObject({ status: "closed", lobbyId: null });
  });
});

describe("darts of the unfinished turn", () => {
  it("survive updates within the turn and go with it", async () => {
    await session.enterLobby("A", anna);
    session.setTurnDarts([T20]);
    session.handleLobbyUpdate(server("A", { spectators: [{ userId: 3 }] }));
    expect(get().darts).toEqual([T20]);
    session.handleLobbyUpdate(server("A", { currentPlayerIndex: 1, players: [serverPlayer(1, 1), serverPlayer(2)] }));
    expect(get().darts).toEqual([]);
  });

  it("come back from the server after a reload, but only the user's own", async () => {
    const darts = [{ x: 1, y: 2, z: 0, score: 20, multiplier: 3 }];
    hub.joinLobby.mockResolvedValueOnce(server("A", { currentTurnDarts: { playerId: 1, darts } }));
    await session.enterLobby("A", anna);
    expect(get().darts).toMatchObject([{ score: 20, multiplier: 3, coordinates: { x: 1, y: 2 } }]);

    const ben = { currentPlayerIndex: 1, currentTurnDarts: { playerId: 2, darts } };
    hub.joinLobby.mockResolvedValueOnce(server("B", ben));
    await session.enterLobby("B", anna);
    expect(get().darts).toEqual([]);
    expect(get().seenDarts).toHaveLength(1);
  });
});

it("leaving for good gives up the seat instead of disconnecting", async () => {
  await session.enterLobby("A", anna);
  await session.leaveLobbyForGood("A", 1);
  expect(hub.leaveLobby).toHaveBeenCalledWith("A", 1);
  expect(hub.disconnectFromLobby).not.toHaveBeenCalled();
  expect(get()).toMatchObject({ status: "closed", lobby: null });
});

describe("another device as the camera", () => {
  const camera = { id: "cam", userId: 1, username: "p1", connected: true, status: "ready" as const, dartsInBoard: 0, requests: [], events: [] };

  it("takes over what the camera reports, but only for cameras of this lobby", async () => {
    await session.enterLobby("A", anna);
    session.handleLobbyUpdate(server("A", { cameras: [camera] }));
    session.handleCameraUpdate({ ...camera, dartsInBoard: 2 });
    session.handleCameraUpdate({ ...camera, id: "other" });
    expect(get().lobby?.cameras).toEqual([{ ...camera, dartsInBoard: 2 }]);
  });

  it("notices the other device only while joining, not after a lost connection", async () => {
    session.handleSeatOnOtherDevice("A");
    expect(get().onOtherDevice).toBe(false);
    hub.joinLobby.mockImplementationOnce(async () => {
      session.handleSeatOnOtherDevice("A");
      return server("A");
    });
    await session.enterLobby("a", anna);
    expect(get().onOtherDevice).toBe(true);

    await session.enterLobby("B", anna);
    session.handleSeatOnOtherDevice("B");
    expect(get().onOtherDevice).toBe(false);
  });
});
