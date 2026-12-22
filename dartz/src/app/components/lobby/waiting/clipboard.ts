import { toast } from "sonner";

/** Copies text and confirms with a toast; reports failure (no permission / insecure context). */
export async function copyText(text: string, successMessage: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(successMessage, { duration: 2000 });
  } catch {
    toast.error("Could not copy. Please copy it manually.");
  }
}

export const lobbyLink = (lobbyId: string): string =>
  `${window.location.origin}/lobby?id=${lobbyId}`;
