import type { FriendlistUser } from "@/app/utils/types";

/** From this many friends on, a search field is quicker than scrolling. */
export const SEARCH_FROM = 9;

/** Friends whose name contains the query, by name. */
export function findFriends(friends: readonly FriendlistUser[], query: string): FriendlistUser[] {
  const wanted = query.trim().toLowerCase();
  return friends
    .filter((f) => f.user && f.user.username.toLowerCase().includes(wanted))
    .sort((a, b) => a.user!.username.localeCompare(b.user!.username));
}

export type Seat = "in" | "away" | "out";

/** Whether a user is in the lobby, has a place there without being connected, or neither. */
export function seatOf(userId: number, placeIds: readonly number[], connectedIds: readonly number[]): Seat {
  if (connectedIds.includes(userId)) return "in";
  return placeIds.includes(userId) ? "away" : "out";
}
