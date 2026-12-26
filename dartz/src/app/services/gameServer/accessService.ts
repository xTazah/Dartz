import { ensureConnected } from "./signalRClient";
import { getHubErrorMessage } from "@/app/utils/hubError";
import { hubPicture } from "@/app/utils/profilePicture";

/** Must match PasswordRequiredMessage in api/Dartz.GameServer/Hubs/GameHub.Access.cs. */
const PASSWORD_REQUIRED = "This lobby is password protected";

/** Must match LobbyPassword.MaxLength on the game server. */
export const MAX_LOBBY_PASSWORD_LENGTH = 64;

/** True if joining failed only because the lobby asks for a password. */
export const isPasswordRequired = (error: unknown): boolean =>
  getHubErrorMessage(error) === PASSWORD_REQUIRED;

/** Sets the lobby password; null removes it. */
export async function setLobbyPassword(lobbyId: string, password: string | null): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("SetLobbyPassword", lobbyId, password);
}

export async function joinLobbyWithPassword(
  lobbyId: string,
  profilePicture: string | null,
  dartColor: string,
  password: string
): Promise<any> {
  const conn = await ensureConnected();
  return conn.invoke("JoinLobbyWithPassword", lobbyId, hubPicture(profilePicture), dartColor, password);
}

/** A running game the user still has a seat in. */
export interface ActiveLobby {
  id: string;
  gameModeKey: string;
  playerNames: string[];
  status: number;
}

export async function getActiveLobby(): Promise<ActiveLobby | null> {
  const conn = await ensureConnected();
  return conn.invoke<ActiveLobby | null>("GetActiveLobby");
}
