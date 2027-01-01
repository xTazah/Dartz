import { forgetLobby, sameLobby, useLobbySession } from "@/app/utils/lobbySessionStore";

/** Turns this device from whatever it is in a lobby into its camera. */
export function becomeCamera(lobbyId: string, navigate: (path: string) => void): void {
  // In the same lobby the server settles what becomes of the seat. Any other one is left with its page.
  if (sameLobby(useLobbySession.getState().lobbyId, lobbyId)) forgetLobby();
  navigate(`/camera?id=${encodeURIComponent(lobbyId)}`);
}
