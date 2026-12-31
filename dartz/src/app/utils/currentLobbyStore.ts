import { create } from "zustand";

/** The lobby the user is in, for inviting friends from anywhere in the app. */
export interface InviteTarget {
  lobbyId: string;
  /** Users currently connected to the lobby as player or spectator. */
  memberIds: number[];
  /** The game is running, so an invitee joins as spectator. */
  spectate: boolean;
}

export const useCurrentLobbyStore = create<{ target: InviteTarget | null }>(() => ({ target: null }));
