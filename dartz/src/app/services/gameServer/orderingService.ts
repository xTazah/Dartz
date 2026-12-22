import { ensureConnected } from "./signalRClient";

/** Sets the throwing order (owner only, before the game starts). */
export async function reorderPlayers(lobbyId: string, userIds: number[]): Promise<void> {
  const conn = await ensureConnected();
  await conn.invoke("ReorderPlayers", lobbyId, userIds);
}
