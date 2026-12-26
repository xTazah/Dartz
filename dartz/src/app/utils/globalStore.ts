import { create } from "zustand";
import { FriendlistUser, User } from "./types";
import FriendsService from "../services/backend/friendsService";
import { queryCache } from "../services/backend/queryCache";
import {
  getBulkOnlineStatus,
  onUserOnline,
  onUserOffline,
} from "../services/gameServer/userService";

interface FriendsState {
  unsubscribeAll: () => void;
  friends: FriendlistUser[] | null;
  setFriends: (friends: FriendlistUser[]) => void;
  updateFriend: (friend: FriendlistUser) => void;
  clearFriends: () => void;
  fetchFriends: (userId: number) => Promise<void>;
}

export const useFriendsStore = create<FriendsState>((set, get) => {
  const friendService = new FriendsService();
  let latestFetch = 0;

  // The list belongs to the signed-in user, so it goes when the user changes.
  queryCache.onClear(() => {
    latestFetch++;
    get().unsubscribeAll();
    set({ friends: null });
  });

  const setOnline = (userId: number, online: boolean) => {
    const friend = get().friends?.find((f) => f.user!.id === userId);
    if (friend && friend.online !== online) get().updateFriend({ ...friend, online });
  };

  /** Replaces the previous listeners, so refetching doesn't pile them up. */
  const listenForPresence = () => {
    get().unsubscribeAll();
    const unsubOnline = onUserOnline((userId) => setOnline(userId, true));
    const unsubOffline = onUserOffline((userId) => setOnline(userId, false));
    set({
      unsubscribeAll: () => {
        unsubOnline();
        unsubOffline();
      },
    });
  };

  return {
    friends: null,
    setFriends: (friends) => set({ friends }),
    updateFriend: (friend) =>
      set((state) => ({
        friends: state.friends
          ? state.friends.map((f) =>
              f.user!.id === friend.user!.id ? friend : f
            )
          : [friend],
      })),
    clearFriends: () => set({ friends: null }),
    fetchFriends: async (userId: number) => {
      const request = ++latestFetch;
      try {
        const response = await friendService.getFriends(userId);
        if (request !== latestFetch) return;
        const users: User[] = response.data;

        // Show the list right away: the online state comes from the game server,
        // which can take up to a minute to wake up.
        const known = new Map(get().friends?.map((f) => [f.user!.id, f.online]));
        set({
          friends: users.map((user) => ({ user, online: known.get(user!.id) ?? false })),
        });
        listenForPresence();

        // Get all online statuses in one call
        const statuses = await getBulkOnlineStatus(users.map((u) => u!.id));
        if (request !== latestFetch) return;
        set((state) => ({
          friends:
            state.friends?.map((f) => ({ ...f, online: statuses[f.user!.id] ?? false })) ?? null,
        }));
      } catch (error) {
        console.error("Error fetching friends:", error);
      }
    },
    unsubscribeAll: () => {},
  };
});
