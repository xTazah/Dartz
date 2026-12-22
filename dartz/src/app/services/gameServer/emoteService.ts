import { ensureConnected, getConnection } from "./signalRClient";

export interface EmoteEvent {
  userId: number;
  emoteId: string;
  id: string;
}

export async function sendEmote(lobbyId: string, emoteId: string): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("SendEmote", lobbyId, emoteId);
}

export function listenToEmotes(onEmote: (event: EmoteEvent) => void): () => void {
  const conn = getConnection();
  conn.on("EmoteReceived", onEmote);
  return () => conn.off("EmoteReceived", onEmote);
}
