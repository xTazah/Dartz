import { getHubErrorMessage, withHubToast } from "@/app/utils/hubError";
import type { CameraEvent, CameraStatus, LobbyCamera } from "@/app/utils/types";
import { ensureConnected, getConnection } from "./signalRClient";

// ==================== THE DEVICE THAT IS THE CAMERA ====================

/**
 * Joins without a seat. Resolves to null if there is no such lobby. `key` comes from the
 * QR code of a player (see getCameraKey), who then gets this camera right away.
 */
export async function joinAsCamera(
  lobbyId: string,
  cameraId: string,
  password: string | null,
  key: string | null
): Promise<any> {
  const conn = await ensureConnected();
  return conn.invoke("JoinAsCamera", lobbyId, cameraId, password, key);
}

/** Answers a player who would like to use this camera. */
export async function answerCameraRequest(
  lobbyId: string,
  cameraId: string,
  userId: number,
  allow: boolean
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("AnswerCameraRequest", lobbyId, cameraId, userId, allow);
}

export async function leaveAsCamera(lobbyId: string, cameraId: string): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("LeaveAsCamera", lobbyId, cameraId);
}

export async function reportCameraStatus(
  lobbyId: string,
  cameraId: string,
  status: CameraStatus,
  dartsInBoard: number
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("ReportCameraStatus", lobbyId, cameraId, status, dartsInBoard);
}

export async function reportCameraEvent(
  lobbyId: string,
  cameraId: string,
  event: Omit<CameraEvent, "seq"> & { id: string }
): Promise<void> {
  const conn = await ensureConnected();
  try {
    await conn.invoke("ReportCameraEvent", lobbyId, cameraId, event);
  } catch (error) {
    // Sending it again wouldn't help, and would hold up the darts after it.
    if (getHubErrorMessage(error) !== "Invalid camera event") throw error;
  }
}

/** A picture of the board only. The server passes it on to nobody but the players who use this camera. */
export async function sendCameraPicture(lobbyId: string, cameraId: string, picture: string): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("SendCameraPicture", lobbyId, cameraId, picture);
}

// ==================== THE DEVICE THAT IS PLAYED ON ====================

/** For the link that makes another device the camera of this one. Works like a password, so show it to nobody else. */
export async function getCameraKey(lobbyId: string): Promise<string> {
  const conn = await ensureConnected();
  return conn.invoke<string>("GetCameraKey", lobbyId);
}

/**
 * Lets a camera in the lobby read the darts of this device's players, or none. The camera
 * of somebody else has to allow it first; the result arrives via LobbyUpdated.
 */
export async function attachCamera(lobbyId: string, cameraId: string | null): Promise<void> {
  await withHubToast(async () => {
    const conn = await ensureConnected();
    await conn.invoke("UseCamera", lobbyId, cameraId);
  }, "Could not change the camera.");
}

export async function getCameraPicture(lobbyId: string, cameraId: string): Promise<string | null> {
  const conn = await ensureConnected();
  return conn.invoke<string | null>("GetCameraPicture", lobbyId, cameraId);
}

export const connectionId = (): string | null => getConnection().connectionId;

// ==================== EVENTS ====================

function listen<A extends unknown[]>(event: string, handler: (...args: A) => void): () => void {
  const conn = getConnection();
  conn.on(event, handler as (...args: any[]) => void);
  return () => conn.off(event, handler as (...args: any[]) => void);
}

export const listenToCamera = (onUpdate: (camera: LobbyCamera) => void) => listen("CameraUpdated", onUpdate);
export const listenToCameraPicture = (onPicture: (cameraId: string, picture: string) => void) =>
  listen("CameraPicture", onPicture);
export const listenToLobbyClosed = (onClosed: (lobbyId: string) => void) => listen("LobbyClosed", onClosed);
export const listenToSeatOnOtherDevice = (onOther: (lobbyId: string) => void) => listen("SeatOnOtherDevice", onOther);
