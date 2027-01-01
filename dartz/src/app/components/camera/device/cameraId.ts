const KEY = "dartz-camera-id";

export const randomId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Stays the same when the page is reloaded, so that the players keep their camera. Per tab,
 * because a second one (scanned again) would fight over it. Per account, because the server doesn't hand a camera over to another one.
 */
export function cameraIdOf(userId: number): string {
  let device: string;
  try {
    device = sessionStorage.getItem(KEY) ?? randomId();
    sessionStorage.setItem(KEY, device);
  } catch {
    device = randomId();
  }
  return `${device}-${userId}`;
}
