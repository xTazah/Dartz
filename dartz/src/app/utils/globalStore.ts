import { create } from "zustand";
import { FriendlistUser, User } from "./types";
import { RETRY_DELAYS_MS, isTemporaryFailure, sleep } from "./backoff";
import FriendsService from "../services/backend/friendsService";
import { queryCache } from "../services/backend/queryCache";
import {
  getBulkOnlineStatus,
  onUserOnline,
  onUserOffline,
} from "../services/gameServer/userService";

interface FriendsState {
  /** null until the list has been loaded once. */
  friends: FriendlistUser[] | null;
  /** The list could not be loaded. Attempts may still go on in the background. */
  failed: boolean;
  /** Loads the list, retrying for about a minute. A list already shown stays until then. */
  fetchFriends: (userId: number) => Promise<void>;
  /** Catches up after the tab was in the background or a connection was lost. */
  refreshFriends: () => Promise<void>;
}

/** So many attempts may fail before the user hears about it. */
const QUIET_ATTEMPTS = 4;
/** Coming back sets off several triggers at once, which should share one request. */
const REFRESH_INTERVAL_MS = 3000;

export const useFriendsStore = create<FriendsState>((set, get) => {
  const friendService = new FriendsService();
  let owner: number | null = null;
  let latestFetch = 0;
  let latestPresence = 0;
  let lastAttemptAt = 0;
  let listening = false;
  /** Kept apart from the list, because the game server may report before the API does. */
  const online = new Map<number, boolean>();

  // The list belongs to the signed-in user, so it goes when the user changes.
  queryCache.onClear(() => {
    latestFetch++;
    latestPresence++;
    owner = null;
    lastAttemptAt = 0;
    online.clear();
    set({ friends: null, failed: false });
  });

  const showPresence = () =>
    set(({ friends }) => {
      const isOnline = (f: FriendlistUser) => online.get(f.user!.id) ?? false;
      if (!friends?.some((f) => f.online !== isOnline(f))) return {};
      return { friends: friends.map((f) => (f.online === isOnline(f) ? f : { ...f, online: isOnline(f) })) };
    });

  const listenForPresence = () => {
    if (listening) return;
    listening = true;
    const update = (isOnline: boolean) => (userId: number) => {
      online.set(userId, isOnline);
      showPresence();
    };
    onUserOnline(update(true));
    onUserOffline(update(false));
  };

  const refreshPresence = async () => {
    const ids = get().friends?.map((f) => f.user!.id);
    if (!ids?.length) return;
    const request = ++latestPresence;
    try {
      const statuses = await getBulkOnlineStatus(ids);
      if (request !== latestPresence) return;
      ids.forEach((id) => online.set(id, statuses[id] ?? false));
      showPresence();
    } catch (error) {
      // Runs again as soon as the connection is back.
      console.warn("Could not load who is online", error);
    }
  };

  const fetchFriends = async (userId: number) => {
    const request = ++latestFetch;
    owner = userId;
    listenForPresence();
    // After a visible failure the next one is reported right away.
    const quietAttempts = get().failed ? 1 : QUIET_ATTEMPTS;
    set({ failed: false });

    for (let attempt = 1; ; attempt++) {
      lastAttemptAt = Date.now();
      try {
        const users: User[] = (await friendService.getFriends<any>(userId)).data;
        if (request !== latestFetch) return;
        // Show the list right away: the online state comes from the game server,
        // which can take up to a minute to wake up.
        set({
          friends: users.map((user) => ({ user, online: online.get(user!.id) ?? false })),
          failed: false,
        });
        return refreshPresence();
      } catch (error) {
        if (request !== latestFetch) return;
        const delay = isTemporaryFailure(error) ? RETRY_DELAYS_MS[attempt - 1] : undefined;
        if (delay === undefined || attempt >= quietAttempts) set({ failed: true });
        if (delay === undefined) return;
        await sleep(delay);
        if (request !== latestFetch) return;
      }
    }
  };

  return {
    friends: null,
    failed: false,
    fetchFriends,
    refreshFriends: async () => {
      if (owner === null) return;
      if (Date.now() - lastAttemptAt < REFRESH_INTERVAL_MS) return refreshPresence();
      return fetchFriends(owner);
    },
  };
});
