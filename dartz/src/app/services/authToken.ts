import axios from "axios";

// The JWT of the signed-in user, for the game server and for REST calls whose cookie
// the browser blocks. In memory only (never localStorage), so nothing is left behind
// for a later XSS bug to find.
let token: string | null = null;

/** The API does not get our cookie: it is third party, which incognito tabs and iOS block. */
let cookieMissing = false;

export function getAuthToken(): string | null {
  return token;
}

/** `null` on logout. */
export function setAuthToken(next: string | null): void {
  token = next;
  if (!next) cookieMissing = false;
}

type AuthHeaders = { Authorization: string } | undefined;

const isUnauthorized = (error: unknown) => axios.isAxiosError(error) && error.response?.status === 401;

/**
 * Relies on the session cookie as long as it works and falls back to the Authorization
 * header after a 401. Not the header right away, because it costs a CORS preflight
 * for every URL.
 */
export async function sendAuthorized<T>(send: (headers: AuthHeaders) => Promise<T>): Promise<T> {
  const current = token;
  const headers = current ? { Authorization: `Bearer ${current}` } : undefined;
  if (cookieMissing) return send(headers);

  try {
    return await send(undefined);
  } catch (error) {
    // Never repeat a request for whoever signed in while it was under way.
    if (!headers || !isUnauthorized(error) || token !== current) throw error;
  }

  try {
    const response = await send(headers);
    if (token === current) cookieMissing = true;
    return response;
  } catch (error) {
    // Any other answer from the API (e.g. 404) means that it accepted the token.
    if (token === current && axios.isAxiosError(error) && error.response && !isUnauthorized(error)) {
      cookieMissing = true;
    }
    throw error;
  }
}

const LOGOUT_CHANNEL = "dartz-logout";

/** Other tabs hold a token of their own, which would keep them signed in. */
export function announceLogout(userId: number): void {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(LOGOUT_CHANNEL);
  channel.postMessage(userId);
  channel.close();
}

/** Runs when a user logged out in another tab. Returns an unsubscribe function. */
export function onLogoutElsewhere(listener: (userId: number) => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const channel = new BroadcastChannel(LOGOUT_CHANNEL);
  channel.onmessage = (event) => listener(event.data);
  return () => channel.close();
}
