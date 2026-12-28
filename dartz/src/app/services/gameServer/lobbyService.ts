import { ensureConnected, getConnection } from "./signalRClient";
import { hubPicture } from "@/app/utils/profilePicture";

export async function checkLobbyExists(lobbyId: string): Promise<boolean> {
  const conn = await ensureConnected();
  return conn.invoke<boolean>("CheckLobbyExists", lobbyId);
}

export async function createLobby(
  lobbyId: string,
  ownerUserId: number,
  ownerUsername: string,
  gameModeKey: string
): Promise<any> {
  const conn = await ensureConnected();
  return conn.invoke("CreateLobby", lobbyId, ownerUserId, ownerUsername, gameModeKey);
}

export async function joinLobby(
  lobbyId: string,
  userId: number,
  username: string,
  initial: string,
  profilePicture: string | null,
  dartColor: string
): Promise<any> {
  const conn = await ensureConnected();
  return conn.invoke(
    "JoinLobby", lobbyId, userId, username, initial, hubPicture(profilePicture), dartColor
  );
}

/** Material and flight picture of the caller's darts. Resolves to the updated lobby. */
export async function setDartDesign(
  lobbyId: string,
  material: string,
  flightPicture: string | null
): Promise<any> {
  const conn = await ensureConnected();
  return conn.invoke("SetDartDesign", lobbyId, material, flightPicture);
}

export async function leaveLobby(
  lobbyId: string,
  userId: number
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("LeaveLobby", lobbyId, userId);
}

export async function changeGameMode(
  lobbyId: string,
  gameModeKey: string
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("ChangeGameMode", lobbyId, gameModeKey);
}

export async function changeSetsAndLegs(
  lobbyId: string,
  sets: number,
  legs: number
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("ChangeSetsAndLegs", lobbyId, sets, legs);
}

export async function changeOutMode(
  lobbyId: string,
  outMode: string
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("ChangeOutMode", lobbyId, outMode);
}

export async function changeCheckoutDifficulty(lobbyId: string, difficulty: string): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("ChangeCheckoutDifficulty", lobbyId, difficulty);
}

export async function changeCheckoutResetAfterThreeDarts(lobbyId: string, reset: boolean): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("ChangeCheckoutResetAfterThreeDarts", lobbyId, reset);
}

export async function changeCheckoutSameSetupForAll(lobbyId: string, sameSetup: boolean): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("ChangeCheckoutSameSetupForAll", lobbyId, sameSetup);
}

/** Adds a local player (password null = no-auth friend). Returns the updated server lobby. */
export async function addLocalPlayer(
  lobbyId: string,
  targetUserId: number,
  password: string | null
): Promise<any> {
  const conn = await ensureConnected();
  return conn.invoke("AddLocalPlayer", lobbyId, targetUserId, password);
}

export async function removeLocalPlayer(
  lobbyId: string,
  targetUserId: number
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("RemoveLocalPlayer", lobbyId, targetUserId);
}

export interface LegWonEvent {
  winnerUserId: number;
  winnerUsername: string;
  setWon: boolean;
  /** Points of the finishing turn; null in sequence modes. */
  checkoutScore: number | null;
}

export function listenToLegWon(onLegWon: (event: LegWonEvent) => void): () => void {
  const conn = getConnection();
  conn.on("LegWon", onLegWon);
  return () => conn.off("LegWon", onLegWon);
}

export async function startGame(lobbyId: string): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("StartGame", lobbyId);
}

export async function submitThrow(
  lobbyId: string,
  userId: number,
  dartThrow: {
    score1: number; multiplier1: number;
    score2: number; multiplier2: number;
    score3: number; multiplier3: number;
  }
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("SubmitThrow", lobbyId, userId, dartThrow);
}

export async function undoTurn(
  lobbyId: string,
  requestingUserId: number
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("UndoTurn", lobbyId, requestingUserId);
}

export async function syncDartPositions(
  lobbyId: string,
  playerId: number,
  darts: Array<{ x: number; y: number; z: number; score?: number; multiplier?: number }>
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("SyncDartPositions", lobbyId, playerId, darts);
}

export function listenToLobby(
  onUpdate: (serverLobby: any) => void
): () => void {
  const conn = getConnection();
  conn.on("LobbyUpdated", onUpdate);
  return () => conn.off("LobbyUpdated", onUpdate);
}

export function listenToDartPositions(
  onUpdate: (playerId: number, darts: any[]) => void
): () => void {
  const conn = getConnection();
  conn.on("DartPositionsUpdated", onUpdate);
  return () => conn.off("DartPositionsUpdated", onUpdate);
}

export function listenToGameFinished(
  onFinished: (winnerUserId: number) => void
): () => void {
  const conn = getConnection();
  conn.on("GameFinished", onFinished);
  return () => conn.off("GameFinished", onFinished);
}

export async function disconnectFromLobby(
  lobbyId: string,
  userId: number
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("DisconnectFromLobby", lobbyId, userId);
}

export async function voteSkipTurn(
  lobbyId: string,
  voterUserId: number
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("VoteSkipTurn", lobbyId, voterUserId);
}

export function listenToSkipVoteUpdate(
  onUpdate: (currentVotes: number, votesNeeded: number) => void
): () => void {
  const conn = getConnection();
  conn.on("SkipVoteUpdate", onUpdate);
  return () => conn.off("SkipVoteUpdate", onUpdate);
}

export function listenToTurnSkipped(
  onSkipped: (skippedUserId: number) => void
): () => void {
  const conn = getConnection();
  conn.on("TurnSkipped", onSkipped);
  return () => conn.off("TurnSkipped", onSkipped);
}
