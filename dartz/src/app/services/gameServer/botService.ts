import type { BotDifficulty } from "@/app/utils/types";
import { withHubToast } from "../../utils/hubError";
import { ensureConnected } from "./signalRClient";

/** Adds a bot (owner only, before the game). Rejections are toasted; resolves to success. */
export async function addBot(lobbyId: string, difficulty: BotDifficulty): Promise<boolean> {
  const added = await withHubToast(async () => {
    const conn = await ensureConnected();
    await conn.invoke("AddBot", lobbyId, difficulty);
    return true;
  }, "Could not add the bot.");
  return added ?? false;
}

export async function removeBot(lobbyId: string, botUserId: number): Promise<boolean> {
  const removed = await withHubToast(async () => {
    const conn = await ensureConnected();
    await conn.invoke("RemoveBot", lobbyId, botUserId);
    return true;
  }, "Could not remove the bot.");
  return removed ?? false;
}
