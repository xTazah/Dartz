import { create } from "zustand";

/** The lobby on screen, for inviting friends from outside the lobby page. */
export interface InviteTarget {
  lobbyId: string;
  /** Users currently connected to the lobby as player or spectator. */
  memberIds: number[];
  /** The game is running, so an invitee joins as spectator. */
  spectate: boolean;
}

export const useCurrentLobbyStore = create<{ target: InviteTarget | null }>(() => ({ target: null }));
