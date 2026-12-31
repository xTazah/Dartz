import { describe, expect, it } from "vitest";
import type { FriendlistUser } from "@/app/utils/types";
import { findFriends, seatOf } from "./friendOrder";

const friend = (id: number, username: string): FriendlistUser =>
  ({ user: { id, username }, online: false }) as FriendlistUser;

describe("findFriends", () => {
  const friends = [friend(1, "emil"), friend(2, "Ben"), friend(3, "anna")];

  it("sorts by name without changing the list", () => {
    expect(findFriends(friends, "").map((f) => f.user!.username)).toEqual(["anna", "Ben", "emil"]);
    expect(friends[0].user!.username).toBe("emil");
  });

  it("ignores case and surrounding spaces", () => {
    expect(findFriends(friends, " bE ").map((f) => f.user!.id)).toEqual([2]);
    expect(findFriends(friends, "x")).toEqual([]);
  });
});

describe("seatOf", () => {
  it("tells connected members, empty seats and others apart", () => {
    expect(seatOf(1, [1, 2], [1])).toBe("in");
    expect(seatOf(2, [1, 2], [1])).toBe("away");
    expect(seatOf(3, [1, 2], [1])).toBe("out");
  });
});
