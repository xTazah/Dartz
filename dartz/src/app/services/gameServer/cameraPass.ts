import { RETRY_DELAYS_MS, sleep } from "@/app/utils/backoff";
import { GAME_SERVER_URL } from "./signalRClient";

/** Lets a device without an account be the camera of one lobby. Good for nothing else. */
export interface CameraPass {
  token: string;
  cameraId: string;
  /** ISO date */
  expires: string;
}

/** A pass that runs out during the game could not reconnect any more. */
const MIN_REMAINING_MS = 8 * 60 * 60 * 1000;

const keyOf = (lobbyId: string) => `dartz-camera-pass:${lobbyId.toUpperCase()}`;

/** From before a reload, so that the players keep their camera. */
function storedPass(lobbyId: string): CameraPass | null {
  try {
    const pass: CameraPass | null = JSON.parse(sessionStorage.getItem(keyOf(lobbyId)) ?? "null");
    return pass && Date.parse(pass.expires) - Date.now() > MIN_REMAINING_MS ? pass : null;
  } catch {
    return null;
  }
}

/** Resolves to null if there is no such lobby. */
export async function getCameraPass(lobbyId: string): Promise<CameraPass | null> {
  const stored = storedPass(lobbyId);
  if (stored) return stored;

  for (const delay of [...RETRY_DELAYS_MS, null]) {
    try {
      const response = await fetch(`${GAME_SERVER_URL}/camera-pass`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lobbyId }),
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`No camera pass: ${response.status}`);
      const pass: CameraPass = await response.json();
      try {
        sessionStorage.setItem(keyOf(lobbyId), JSON.stringify(pass));
      } catch {
        // Then it is a new camera after a reload.
      }
      return pass;
    } catch (error) {
      if (delay === null) throw error;
      await sleep(delay); // the server may be waking up
    }
  }
  return null;
}
