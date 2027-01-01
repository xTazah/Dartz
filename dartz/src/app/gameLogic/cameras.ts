import { CameraEvent, Lobby, LobbyCamera, Player } from "@/app/utils/types";
import { isLocalPlayer } from "./matchFormat";

/** The user's own seat; a local player's seat belongs to somebody else's device. */
export const ownSeat = (lobby: Pick<Lobby, "players">, userId: number | undefined): Player | undefined =>
  lobby.players.find((p) => p.user?.id === userId && !isLocalPlayer(p));

/** The seat whose device enters this player's darts. */
const seatOf = (lobby: Pick<Lobby, "players">, player: Player | undefined): Player | undefined =>
  player && isLocalPlayer(player) ? ownSeat(lobby, player.controlledByUserId!) : player;

/** The other device that reads the darts of a player, if any. */
export function cameraFor(lobby: Pick<Lobby, "players" | "cameras">, player: Player | undefined): LobbyCamera | undefined {
  const id = seatOf(lobby, player)?.cameraId;
  return id ? lobby.cameras?.find((c) => c.id === id) : undefined;
}

/** Everybody whose darts a camera reads. */
export const playersOf = (lobby: Pick<Lobby, "players">, cameraId: string): Player[] =>
  lobby.players.filter((p) => seatOf(lobby, p)?.cameraId === cameraId);

/** Everybody who throws on the device of this user. */
export const playersOnDevice = (lobby: Pick<Lobby, "players">, userId: number | undefined): Player[] =>
  lobby.players.filter((p) => userId !== undefined && seatOf(lobby, p)?.user?.id === userId);

const list = (words: string[]): string =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;

const nameOf = (p: Player) => p.user?.username ?? "a player";

/** "ben, clara and dave" */
export const listNames = (players: Player[]): string => list(players.map(nameOf));

/** "your darts", "your and ben's darts" */
export const whoseDarts = (players: Player[], meId?: number): string =>
  `${list(players.map((p) => (p.user?.id === meId ? "your" : `${nameOf(p)}'s`)))} darts`;

/** `guest` is the name of one that isn't signed in. */
export const cameraName = (camera: LobbyCamera, meId: number | undefined, guest = "A new camera"): string =>
  camera.userId === meId ? "Your camera" : camera.username ? `${camera.username}'s camera` : guest;

/** A connected camera that nobody uses yet, to offer it to somebody without one. */
export function cameraOnOffer(lobby: Lobby, meId: number | undefined): LobbyCamera | undefined {
  const seat = ownSeat(lobby, meId);
  if (!seat || cameraFor(lobby, seat)) return undefined;
  return lobby.cameras?.find((c) => c.connected && playersOf(lobby, c.id).length === 0);
}

/**
 * Where to go on in the events of a camera when it isn't known which ones were taken over,
 * e.g. after a reload: the darts that are already entered are taken for the first ones it saw.
 * Returns the seq of the last event to skip.
 */
export function resumeAfter(events: CameraEvent[], turn: string, entered: number): number {
  const seen = events.filter((e) => e.turn === turn && e.type === "dart");
  return entered > 0 ? seen[Math.min(entered, seen.length) - 1]?.seq ?? 0 : 0;
}
