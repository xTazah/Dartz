import { describe, expect, it } from "vitest";
import type { CameraEvent, Lobby, LobbyCamera, Player } from "@/app/utils/types";
import { cameraFor, cameraName, cameraOnOffer, listNames, ownSeat, playersOf, playersOnDevice, resumeAfter, whoseDarts } from "./cameras";

const player = (id: number, username: string, rest: Partial<Player> = {}) =>
  ({ user: { id, username }, controlledByUserId: null, ...rest }) as Player;
const camera = (id: string, userId = 1, rest: Partial<LobbyCamera> = {}) =>
  ({ id, userId, username: `user${userId}`, connected: true, events: [], ...rest }) as LobbyCamera;

// anna plays with ben on her tablet, dave joined from his own home.
const lobby = (rest: Partial<Lobby> = {}) =>
  ({
    players: [player(1, "anna", { cameraId: "cam" }), player(2, "ben", { controlledByUserId: 1 }), player(4, "dave")],
    cameras: [camera("cam")],
    ...rest,
  }) as Lobby;

describe("who a camera reads for", () => {
  it("covers the player and the local players on their device, nobody else", () => {
    const l = lobby();
    expect(l.players.map((p) => cameraFor(l, p)?.id)).toEqual(["cam", "cam", undefined]);
    expect(playersOf(l, "cam").map((p) => p.user?.username)).toEqual(["anna", "ben"]);
  });

  it("is nobody once the camera has left", () => {
    const l = lobby({ cameras: [] });
    expect(cameraFor(l, l.players[0])).toBeUndefined();
  });

  it("lists who throws on a device", () => {
    expect(playersOnDevice(lobby(), 1)).toHaveLength(2);
    expect(playersOnDevice(lobby(), 4)).toHaveLength(1);
    expect(playersOnDevice(lobby(), undefined)).toEqual([]);
  });

  it("does not take a local player's seat for their own", () => {
    expect(ownSeat(lobby(), 2)).toBeUndefined();
    expect(ownSeat(lobby(), 1)?.user?.username).toBe("anna");
  });
});

describe("offering a camera", () => {
  it("does not bother others about a camera that is in use", () => {
    expect(cameraOnOffer(lobby(), 4)).toBeUndefined();
  });

  it("offers an unused one to players without a camera", () => {
    const l = lobby({ cameras: [camera("cam"), camera("new", 9)] });
    expect(cameraOnOffer(l, 4)?.id).toBe("new");
    expect(cameraOnOffer(l, 1)).toBeUndefined();
    expect(cameraOnOffer(l, 7)).toBeUndefined();
  });

  it("does not offer one that is offline", () => {
    expect(cameraOnOffer(lobby({ cameras: [camera("new", 9, { connected: false })] }), 4)).toBeUndefined();
  });
});

it("names players and cameras", () => {
  const { players } = lobby();
  expect(listNames(players)).toBe("anna, ben and dave");
  expect(whoseDarts(players.slice(0, 1), 1)).toBe("your darts");
  expect(whoseDarts(players, 1)).toBe("your, ben's and dave's darts");
  expect(listNames([])).toBe("");
  expect(cameraName(camera("x", 1), 1)).toBe("Your camera");
  expect(cameraName(camera("x", 2), 1)).toBe("user2's camera");
  expect(cameraName(camera("x", 0, { username: "" }), 1)).toBe("A new camera");
});

describe("going on after a reload", () => {
  const event = (seq: number, type: CameraEvent["type"] = "dart", turn = "t") => ({ seq, type, turn }) as CameraEvent;
  const events = [event(3, "dart", "before"), event(4), event(5), event(7, "cleared")];

  it("takes over everything when nothing was entered", () => expect(resumeAfter(events, "t", 0)).toBe(0));
  it("goes on after the darts that are there", () => {
    expect(resumeAfter(events, "t", 1)).toBe(4);
    expect(resumeAfter(events, "t", 2)).toBe(5);
  });
  it("copes with more darts than the camera saw", () => {
    expect(resumeAfter(events, "t", 3)).toBe(5);
    expect(resumeAfter([], "t", 2)).toBe(0);
  });
});
