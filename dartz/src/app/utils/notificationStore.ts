import { create } from "zustand";
import { FriendRequest, LobbyInvite } from "./types";
import { queryCache } from "../services/backend/queryCache";
import {
  onFriendRequestReceived,
  onLobbyInviteReceived,
  onLobbyInviteRemoved,
  onPendingFriendRequests,
  onPendingInvites,
} from "../services/gameServer/userService";

interface NotificationState {
  lobbyInvites: Record<string, LobbyInvite>;
  friendRequests: Record<string, FriendRequest>;
  setInvite: (key: string, invite: LobbyInvite | null) => void;
  setRequest: (key: string, request: FriendRequest | null) => void;
}

/** A copy with the entry set, or without it for `null`. */
function withEntry<T>(entries: Record<string, T>, key: string, value: T | null): Record<string, T> {
  const { [key]: _previous, ...others } = entries;
  return value === null ? others : { ...others, [key]: value };
}

const byKey = (items: any[]) => Object.fromEntries(items.map((item) => [item.key, item]));

export const useNotificationStore = create<NotificationState>((set) => {
  queryCache.onClear(() => set({ lobbyInvites: {}, friendRequests: {} }));
  return {
    lobbyInvites: {},
    friendRequests: {},
    setInvite: (key, invite) =>
      set((s) => ({ lobbyInvites: withEntry(s.lobbyInvites, key, invite) })),
    setRequest: (key, request) =>
      set((s) => ({ friendRequests: withEntry(s.friendRequests, key, request) })),
  };
});

let listening = false;

/**
 * Has to run before the user is registered: the game server answers that with everything
 * still pending, and after a login the friend list is not on the page yet.
 */
export function listenForNotifications(): void {
  if (listening) return;
  listening = true;
  const { setInvite, setRequest } = useNotificationStore.getState();
  onPendingInvites((invites) => useNotificationStore.setState({ lobbyInvites: byKey(invites) }));
  onPendingFriendRequests((requests) => useNotificationStore.setState({ friendRequests: byKey(requests) }));
  onLobbyInviteReceived((invite) => setInvite(invite.key, invite));
  onLobbyInviteRemoved((key) => setInvite(key, null));
  onFriendRequestReceived((request) => setRequest(request.key, request));
}
