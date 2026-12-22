import { toast } from "sonner";

/**
 * The game server rejects user actions with a HubException. SignalR surfaces
 * it as "An unexpected error occurred invoking 'X' on the server. HubException: <message>";
 * this extracts the readable part.
 */
export function getHubErrorMessage(error: unknown, fallback = "Something went wrong."): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (!raw) return fallback;
  const match = raw.match(/HubException:\s*([\s\S]*)$/);
  // Without the marker it is a transport/network error: its text is not meant for users.
  return match ? match[1].trim() || fallback : fallback;
}

export function toastHubError(error: unknown, fallback?: string): void {
  toast.error(getHubErrorMessage(error, fallback));
}

/** Runs a hub call; on rejection shows a toast and resolves to null. */
export async function withHubToast<T>(call: () => Promise<T>, fallback?: string): Promise<T | null> {
  try {
    return await call();
  } catch (error) {
    console.error(error);
    toastHubError(error, fallback);
    return null;
  }
}
