import { ensureConnected, getConnection } from "./signalRClient";
import { ChatDraft, ChatMessage } from "../../utils/chat";

// ==================== LOBBY CHAT ====================

export async function getLobbyChat(lobbyId: string): Promise<ChatMessage[]> {
  const conn = await ensureConnected();
  return conn.invoke<ChatMessage[]>("GetLobbyChat", lobbyId);
}

export async function sendLobbyMessage(lobbyId: string, draft: ChatDraft): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("SendLobbyMessage", lobbyId, draft.text, draft.gif);
}

export async function reactToLobbyMessage(
  lobbyId: string,
  messageId: number,
  emoji: string,
  active: boolean
): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("ReactToLobbyMessage", lobbyId, messageId, emoji, active);
}

export async function deleteLobbyMessage(lobbyId: string, messageId: number): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("DeleteLobbyMessage", lobbyId, messageId);
}

/** New messages as well as changed ones. */
export function listenToLobbyChat(callback: (lobbyId: string, message: ChatMessage) => void): () => void {
  const conn = getConnection();
  conn.on("LobbyChatMessage", callback);
  return () => conn.off("LobbyChatMessage", callback);
}

// ==================== DIRECT MESSAGES ====================
// They are stored by the REST API. The game server only passes on that something
// changed, so losing a signal costs nothing but the live update.

async function signal(method: string, ...args: unknown[]): Promise<void> {
  try {
    const conn = await ensureConnected();
    await conn.send(method, ...args);
  } catch (error) {
    console.warn("Could not send a chat signal", error);
  }
}

export const signalDirectMessage = (friendId: number, messageId: number, isNew: boolean) =>
  signal("SignalDirectMessage", friendId, messageId, isNew);

export const signalConversationRead = (friendId: number) => signal("SignalConversationRead", friendId);

export function listenToDirectMessages(
  callback: (friendId: number, messageId: number, isNew: boolean) => void
): () => void {
  const conn = getConnection();
  conn.on("DirectMessageChanged", callback);
  return () => conn.off("DirectMessageChanged", callback);
}

export function listenToConversationRead(callback: (friendId: number) => void): () => void {
  const conn = getConnection();
  conn.on("ConversationRead", callback);
  return () => conn.off("ConversationRead", callback);
}
