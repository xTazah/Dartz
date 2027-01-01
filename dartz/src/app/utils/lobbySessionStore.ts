import { SetStateAction } from "react";
import { toast } from "sonner";
import { create } from "zustand";
import { makeDart, SeenDart, TurnDart, turnKeyOf } from "../components/lobby/game/turn";
import { canThrowFor, getMatchFormat, toSetsAndLegs } from "../gameLogic/matchFormat";
import LobbyHandler, { mapServerLobbyToLobby } from "../handlers/lobbyHandler";
import { ActiveLobby, getActiveLobby, isPasswordRequired } from "../services/gameServer/accessService";
import { disconnectFromLobby, leaveLobby } from "../services/gameServer/lobbyService";
import { isX01Key } from "./constants";
import { getHubErrorMessage } from "./hubError";
import { getPreferences } from "./preferencesStore";
import { GameMode, Lobby, LobbyCamera, Multiplier, User } from "./types";

/**
 * - connecting: joining or creating; the lobby may already be there.
 * - locked: the lobby asks for its password.
 * - closed: was in a lobby (or tried to be), and left it or could not enter.
 */
export type SessionStatus = "idle" | "connecting" | "locked" | "joined" | "closed";

interface LobbySession {
  status: SessionStatus;
  /** Set before the lobby itself; updates for any other lobby are ignored. */
  lobbyId: string | null;
  lobby: Lobby | null;
  /** Entered on this device in the unfinished turn. */
  darts: TurnDart[];
  /** Darts of the unfinished turn as the server knows them, for turns thrown on another device. */
  seenDarts: SeenDart[];
  /** Without a session: a running game the user still has a seat in. */
  rejoinable: ActiveLobby | null;
  /** Last event taken over from another device that is the camera. */
  cameraSeen: { cameraId: string; seq: number } | null;
  /** The same account was already in this lobby on another device when this one joined. */
  onOtherDevice: boolean;
}

const NO_SESSION = {
  lobbyId: null,
  lobby: null,
  darts: [],
  seenDarts: [],
  rejoinable: null,
  cameraSeen: null,
  onOtherDevice: false,
};

/**
 * The lobby the user is in. It outlives the lobby page, so looking something up
 * on another page leaves neither the lobby nor a running game. Kept alive by
 * LobbySessionHost; the lobby page and the live game bar are views on it.
 */
export const useLobbySession = create<LobbySession>(() => ({ status: "idle", ...NO_SESSION }));
const { getState: get, setState: set } = useLobbySession;

/** Lobby codes are case-insensitive on the server. */
export const sameLobby = (a: string | null | undefined, b: string | null | undefined): boolean =>
  !!a && !!b && a.toUpperCase() === b.toUpperCase();

/** Whoever entered the current lobby. */
let me: User = null;
/** Counts what the user entered or left, so that late answers for something older are dropped. */
let latest = 0;
let creatingMode: string | null = null;

// ==================== STATE OF THE LOBBY ====================

const toSeenDarts = (darts: any): SeenDart[] =>
  (Array.isArray(darts) ? darts : []).map((d: any) => ({
    score: d.score ?? 0,
    multiplier: d.multiplier ?? Multiplier.Single,
    coordinates: { x: d.x, y: d.y, z: d.z },
  }));

function putLobby(lobby: Lobby, rest: Partial<LobbySession> = {}) {
  set((s) => {
    const player = lobby.players[lobby.currentPlayerIndex];
    const live = lobby.customData?.currentTurnDarts;
    const seenDarts = live && live.playerId === player?.user?.id ? toSeenDarts(live.darts) : [];
    let darts = s.darts;
    if (!s.lobby) {
      // Back after a reload: the server still knows the darts of the unfinished turn.
      const restored = canThrowFor(player, me?.id) ? seenDarts : [];
      darts = restored.flatMap((d) => makeDart(d.score, d.multiplier, d.coordinates) ?? []);
    } else if (turnKeyOf(s.lobby) !== turnKeyOf(lobby)) {
      darts = [];
    }
    return { lobby, darts, seenDarts, ...rest };
  });
}

export function handleLobbyUpdate(serverLobby: any): void {
  if (sameLobby(serverLobby?.id, get().lobbyId)) putLobby(mapServerLobbyToLobby(serverLobby));
}

/** Live darts of whoever is throwing on another device. */
export function handleDartPositions(playerId: number, darts: any[]): void {
  const { lobby } = get();
  if (lobby?.players[lobby.currentPlayerIndex]?.user?.id === playerId) set({ seenDarts: toSeenDarts(darts) });
}

export function handleCameraUpdate(camera: LobbyCamera): void {
  set(({ lobby }) => {
    const cameras = lobby?.cameras ?? [];
    if (!lobby || !cameras.some((c) => c.id === camera.id)) return {};
    return { lobby: { ...lobby, cameras: cameras.map((c) => (c.id === camera.id ? camera : c)) } };
  });
}

/** Only counts while joining: after a lost connection the "other device" is this one. */
export function handleSeatOnOtherDevice(lobbyId: string): void {
  const { status, lobbyId: entering } = get();
  if (status === "connecting" && sameLobby(lobbyId, entering)) set({ onOtherDevice: true });
}

export const setTurnDarts = (next: SetStateAction<TurnDart[]>): void =>
  set((s) => ({ darts: typeof next === "function" ? next(s.darts) : next }));

// ==================== ENTERING ====================

/** Lets go of the current lobby; the seat there stays as disconnected. */
function detach(): void {
  const { status, lobbyId } = get();
  if (me && lobbyId && (status === "connecting" || status === "joined")) {
    disconnectFromLobby(lobbyId, me.id).catch(() => {});
  }
}

function begin(user: User, lobbyId: string | null): number {
  detach();
  me = user;
  creatingMode = null;
  set({ ...NO_SESSION, status: "connecting", lobbyId });
  return ++latest;
}

function close(): void {
  latest++;
  creatingMode = null;
  set({ ...NO_SESSION, status: "closed" });
}

function lobbyGone(): void {
  toast.error("Lobby not found or no longer exists.");
  close();
}

/** Joins a lobby, or takes the seat there back. Does nothing if the user is in it already. */
export async function enterLobby(id: string, user: User): Promise<void> {
  const { status, lobbyId } = get();
  if ((status === "connecting" || status === "joined") && sameLobby(id, lobbyId)) return;

  const attempt = begin(user, id);
  try {
    const joined = await LobbyHandler.joinLobby(id, user);
    if (attempt !== latest) return;
    if (joined) putLobby(joined, { status: "joined", lobbyId: joined.id || id });
    else lobbyGone();
  } catch (error) {
    if (attempt !== latest) return;
    if (isPasswordRequired(error)) set({ status: "locked" });
    else failed(error);
  }
}

/** Rejects with the server's message when the password is wrong. */
export async function submitLobbyPassword(password: string): Promise<void> {
  const { status, lobbyId } = get();
  if (status !== "locked" || !lobbyId) return;
  const attempt = latest;
  const joined = await LobbyHandler.joinLobbyWithPassword(lobbyId, me, password);
  if (attempt !== latest) {
    // Cancelled or moved on while joining: don't stay behind as connected.
    if (joined && me && !sameLobby(lobbyId, get().lobbyId)) disconnectFromLobby(joined.id, me.id).catch(() => {});
    return;
  }
  if (joined) putLobby(joined, { status: "joined", lobbyId: joined.id || lobbyId });
  else lobbyGone();
}

export async function createLobby(gameMode: GameMode, user: User): Promise<void> {
  if (get().status === "connecting" && creatingMode === gameMode.key) return;

  const attempt = begin(user, null);
  creatingMode = gameMode.key;
  try {
    const id = await LobbyHandler.createLobby(user, gameMode);
    if (attempt !== latest) return; // the server clears lobbies that nobody joined
    set({ lobbyId: id });
    const joined = await LobbyHandler.joinLobby(id, user);
    if (attempt !== latest) return;
    if (!joined) return lobbyGone();
    putLobby(joined, { status: "joined", lobbyId: joined.id || id });

    // Apply the user's default match settings (results arrive via LobbyUpdated).
    const prefs = getPreferences();
    const { sets, legs } = toSetsAndLegs({
      type: prefs.defaultMatchFormat,
      sets: prefs.defaultSets,
      legs: prefs.defaultLegs,
    });
    const current = toSetsAndLegs(getMatchFormat(joined));
    // Sent together to save a round trip; the server handles them in order.
    await Promise.all([
      current.sets !== sets || current.legs !== legs ? LobbyHandler.changeSetsAndLegs(id, sets, legs) : null,
      isX01Key(gameMode.key) && joined.outMode !== prefs.defaultOutMode
        ? LobbyHandler.changeOutMode(id, prefs.defaultOutMode)
        : null,
    ]);
  } catch (error) {
    if (attempt === latest) failed(error);
  }
}

function failed(error: unknown): void {
  console.error("Failed to join lobby:", error);
  // e.g. "Lobby is full" from the server, or a network failure.
  toast.error(getHubErrorMessage(error, "Failed to connect to lobby."));
  close();
}

/**
 * Takes the seat back after a lost connection, which the server only knows as a
 * new one. Also passes on a changed dart design.
 */
export async function rejoinLobby(user: User): Promise<void> {
  const { status, lobbyId } = get();
  if (status !== "joined" || !lobbyId || !user) return;
  me = user;
  const attempt = latest;
  try {
    const joined = await LobbyHandler.joinLobby(lobbyId, user);
    if (attempt !== latest) return;
    if (joined) putLobby(joined);
    else lobbyGone();
  } catch (error) {
    console.error("Failed to rejoin the lobby:", error);
  }
}

// ==================== LEAVING ====================

/** Leaves the lobby but keeps the seat, shown to the others as disconnected. */
export function disconnectLobby(): void {
  detach();
  close();
}

/** This device goes on in the lobby as its camera, and the server is told so by joining as one. */
export function forgetLobby(): void {
  latest++;
  creatingMode = null;
  // Not "closed", which leads to the homescreen.
  set({ ...NO_SESSION, status: "idle" });
}

/** Gives up the seat in the current lobby, or in a running game without a session. */
export async function leaveLobbyForGood(lobbyId: string, userId: number): Promise<void> {
  const leaving = leaveLobby(lobbyId, userId);
  if (sameLobby(lobbyId, get().lobbyId)) close();
  else set({ rejoinable: null });
  try {
    await leaving;
  } catch (error) {
    toast.error(getHubErrorMessage(error, "Could not leave the lobby. Please try again."));
  }
  await refreshRejoinable().catch(() => {}); // there may be another running game
}

/** The user logged out. Without a connection the others already know. */
export function resetLobbySession(connected: boolean): void {
  if (connected) detach();
  latest++;
  creatingMode = null;
  me = null;
  set({ ...NO_SESSION, status: "idle" });
}

let latestCheck = 0;

/** Rejects when the server can't be reached; the offer to rejoin then stays as it is. */
export async function refreshRejoinable(): Promise<void> {
  const check = ++latestCheck;
  const session = latest;
  const active = await getActiveLobby();
  if (check === latestCheck && session === latest) set({ rejoinable: active });
}
