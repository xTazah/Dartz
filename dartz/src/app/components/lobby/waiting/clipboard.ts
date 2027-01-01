import { toast } from "sonner";

/**
 * Copies text and resolves to whether it worked. Confirms with a toast, unless the
 * caller shows that itself; failure (no permission / insecure context) is always reported.
 */
export async function copyText(text: string, successMessage?: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    if (successMessage) toast.success(successMessage, { duration: 2000 });
    return true;
  } catch {
    toast.error("Could not copy. Please copy it manually.");
    return false;
  }
}

export const lobbyLink = (lobbyId: string): string =>
  `${window.location.origin}/lobby?id=${lobbyId}`;

/** Opens the lobby on another device that only reads the darts, for the player the key belongs to. */
export const cameraLink = (lobbyId: string, key: string | null): string =>
  `${window.location.origin}/camera?id=${lobbyId}${key ? `&key=${encodeURIComponent(key)}` : ""}`;
