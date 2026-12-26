import {
  HubConnectionBuilder,
  HubConnection,
  HubConnectionState,
  LogLevel,
} from "@microsoft/signalr";

const GAME_SERVER_URL =
  process.env.NEXT_PUBLIC_GAME_SERVER_URL || "http://localhost:5063";

let connection: HubConnection | null = null;
let startPromise: Promise<void> | null = null;

// A new connection is unknown to the server until it registers again.
let registeredUser: { id: number; username: string } | null = null;
const reconnectListeners = new Set<() => void>();

/** Runs after a lost connection is back and registered. Returns an unsubscribe function. */
export function onReconnected(listener: () => void): () => void {
  reconnectListeners.add(listener);
  return () => { reconnectListeners.delete(listener); };
}

async function handleReconnected(conn: HubConnection): Promise<void> {
  if (!registeredUser) return; // first connect, or logged out
  try {
    await conn.invoke("Register", registeredUser.id, registeredUser.username);
  } catch (error) {
    console.warn("Could not register after reconnecting", error);
    return;
  }
  reconnectListeners.forEach((listener) => listener());
}

// JWT for the game-server connection, kept in memory only (never localStorage,
// so it isn't exposed to XSS). Set from the login/session response.
let accessToken: string | null = null;

export function setGameServerToken(token: string | null): void {
  accessToken = token;
}

/**
 * Connecting needs the JWT from the session restore, and both servers may be
 * cold-starting. Pinging this one right away lets them wake up in parallel
 * instead of one after the other. The response is irrelevant.
 */
export function wakeGameServer(): void {
  fetch(`${GAME_SERVER_URL}/health`, { mode: "no-cors", credentials: "omit", cache: "no-store" }).catch(() => {});
}

export function getConnection(): HubConnection {
  if (!connection) {
    connection = new HubConnectionBuilder()
      .withUrl(`${GAME_SERVER_URL}/gamehub`, {
        accessTokenFactory: () => accessToken ?? "",
      })
      .withAutomaticReconnect([0, 1000, 2000, 5000, 10000, 30000])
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

export async function registerUser(
  userId: number,
  username: string
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("Register", userId, username);
  registeredUser = { id: userId, username };
}

export async function disconnectSignalR(): Promise<void> {
  registeredUser = null;
  if (connection && connection.state !== HubConnectionState.Disconnected) {
    await connection.stop();
  }
}
