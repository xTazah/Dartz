import {
  HubConnectionBuilder,
  HubConnection,
  HubConnectionState,
  LogLevel,
} from "@microsoft/signalr";
import { getAuthToken } from "../authToken";

export const GAME_SERVER_URL =
  process.env.NEXT_PUBLIC_GAME_SERVER_URL || "http://localhost:5063";

let connection: HubConnection | null = null;
let startPromise: Promise<void> | null = null;

/** Who should be registered, whether or not that has worked yet. */
let wantedUser: { id: number; username: string } | null = null;
// A new connection is unknown to the server until it registers again.
let registeredUser: { id: number; username: string } | null = null;
/** A device that is only a camera and not signed in. */
let guest: { token: string; wasConnected: boolean } | null = null;
const reconnectListeners = new Set<() => void>();

/** Runs after a lost connection is back and registered. Returns an unsubscribe function. */
export function onReconnected(listener: () => void): () => void {
  reconnectListeners.add(listener);
  return () => { reconnectListeners.delete(listener); };
}

async function handleReconnected(conn: HubConnection): Promise<void> {
  if (registeredUser) {
    try {
      await conn.invoke("Register", registeredUser.id, registeredUser.username);
    } catch (error) {
      console.warn("Could not register after reconnecting", error);
      return;
    }
  } else if (!guest?.wasConnected) {
    if (guest) guest.wasConnected = true;
    return; // first connect, or logged out
  }
  reconnectListeners.forEach((listener) => listener());
}

/**
 * Connecting needs the JWT from the session restore, and both servers may be
 * cold-starting. Pinging this one right away lets them wake up in parallel
 * instead of one after the other. The response is irrelevant.
 */
export function wakeGameServer(): void {
  fetch(`${GAME_SERVER_URL}/health`, { mode: "no-cors", credentials: "omit", cache: "no-store" }).catch(() => {});
}

const RECONNECT_DELAYS_MS = [0, 1000, 2000, 5000, 10000, 30000];

export function getConnection(): HubConnection {
  if (!connection) {
    connection = new HubConnectionBuilder()
      .withUrl(`${GAME_SERVER_URL}/gamehub`, {
        accessTokenFactory: () => getAuthToken() ?? guest?.token ?? "",
      })
      .withAutomaticReconnect({
        // Don't give up while somebody is looking. Hidden tabs do, and reconnect on return.
        nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
          RECONNECT_DELAYS_MS[previousRetryCount] ??
          (document.visibilityState === "visible" ? 30000 : null),
      })
      .configureLogging(LogLevel.Information)
      .build();
    const created = connection;
    created.onreconnected(() => handleReconnected(created));
  }
  return connection;
}

// withAutomaticReconnect only covers reconnects AFTER a successful initial
// connect — it doesn't retry the first conn.start(). Render free tier spins
// the container down after idle, so the first request after a cold period
// can take ~60s. Retry the initial handshake with capped backoff so F5 /
// direct-URL visits wait out the cold start instead of bouncing the user
// back to home.
const INITIAL_CONNECT_DELAYS_MS = [0, 1000, 2000, 4000, 8000, 15000, 15000, 15000];

async function startWithRetry(conn: HubConnection): Promise<void> {
  let lastErr: unknown;
  for (const delay of INITIAL_CONNECT_DELAYS_MS) {
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    try {
      await conn.start();
      void handleReconnected(conn);
      return;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

export async function ensureConnected(): Promise<HubConnection> {
  const conn = getConnection();
  if (conn.state === HubConnectionState.Connected) return conn;

  // Coalesce concurrent callers onto a single start promise so parallel
  // invocations during page load (registerUser + joinLobby on F5) don't race.
  if (!startPromise && conn.state === HubConnectionState.Disconnected) {
    startPromise = startWithRetry(conn).finally(() => {
      startPromise = null;
    });
  }
  if (startPromise) await startPromise;
  return conn;
}

/** Reconnects at once if the connection was given up or waits for its next attempt. */
export async function reviveConnection(): Promise<void> {
  if ((!wantedUser && !guest) || startPromise) return;
  const conn = getConnection();
  if (conn.state === HubConnectionState.Reconnecting) {
    startPromise = conn
      .stop()
      .then(() => startWithRetry(conn))
      .finally(() => {
        startPromise = null;
      });
  }
  await ensureConnected();
  if (registeredUser || !wantedUser) return; // startWithRetry has registered again
  await registerUser(wantedUser.id, wantedUser.username);
  reconnectListeners.forEach((listener) => listener());
}

/** Long enough for the last message of a camera, that it leaves. */
const GUEST_GOODBYE_MS = 300;

/** Connects with a camera pass instead of an account. Returns the function that ends it. */
export function startGuest(token: string): () => void {
  const mine = { token, wasConnected: false };
  guest = mine;
  return () => {
    setTimeout(() => {
      if (guest !== mine) return;
      guest = null;
      // Whoever signs in next needs a connection of their own.
      if (!wantedUser) void connection?.stop();
    }, GUEST_GOODBYE_MS);
  };
}

export const isConnected = (): boolean => connection?.state === HubConnectionState.Connected;

export async function registerUser(
  userId: number,
  username: string
): Promise<void> {
  wantedUser = { id: userId, username };
  const conn = await ensureConnected();
  await conn.invoke("Register", userId, username);
  registeredUser = { id: userId, username };
}

export async function disconnectSignalR(): Promise<void> {
  wantedUser = null;
  registeredUser = null;
  if (connection && connection.state !== HubConnectionState.Disconnected) {
    await connection.stop();
  }
}
