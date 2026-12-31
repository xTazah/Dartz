import { AxiosError, AxiosResponse } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hub = vi.hoisted(() => ({
  getBulkOnlineStatus: vi.fn(),
  online: (_id: number) => {},
}));
vi.mock("../services/gameServer/userService", () => ({
  getBulkOnlineStatus: hub.getBulkOnlineStatus,
  onUserOnline: (callback: (id: number) => void) => { hub.online = callback; },
  onUserOffline: () => {},
}));

import FriendsService from "../services/backend/friendsService";
import { queryCache } from "../services/backend/queryCache";
import { useFriendsStore } from "./globalStore";

const failWith = (status?: number) =>
  new AxiosError("failed", undefined, undefined, undefined, status ? ({ status } as AxiosResponse) : undefined);
const answer = (...ids: number[]) => ({ status: 200, data: ids.map((id) => ({ id, username: `p${id}` })) });

const store = () => useFriendsStore.getState();
const shown = () => store().friends?.map((f) => [f.user!.id, f.online]);

describe("friends store", () => {
  const getFriends = vi.spyOn(FriendsService.prototype, "getFriends");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    getFriends.mockReset();
    hub.getBulkOnlineStatus.mockReset().mockResolvedValue({ 2: true });
    queryCache.clear();
  });
  afterEach(() => vi.useRealTimers());

  it("retries with growing delays until the list loads", async () => {
    getFriends.mockRejectedValueOnce(failWith(503)).mockRejectedValueOnce(failWith()).mockResolvedValue(answer(2, 3));
    void store().fetchFriends(1);
    await vi.advanceTimersByTimeAsync(2900);
    expect(getFriends).toHaveBeenCalledTimes(2);
    expect(store()).toMatchObject({ friends: null, failed: false });
    await vi.advanceTimersByTimeAsync(200);
    expect(shown()).toEqual([[2, true], [3, false]]);
  });

  it("reports a lasting failure while it goes on trying", async () => {
    getFriends.mockRejectedValue(failWith(503));
    void store().fetchFriends(1);
    await vi.advanceTimersByTimeAsync(7100);
    expect(store().failed).toBe(true);
    getFriends.mockResolvedValue(answer(2));
    await vi.advanceTimersByTimeAsync(8000);
    expect(store().failed).toBe(false);
    expect(shown()).toEqual([[2, true]]);
  });

  it("gives up at once when the API refuses", async () => {
    getFriends.mockRejectedValue(failWith(401));
    await store().fetchFriends(1);
    expect(store().failed).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(getFriends).toHaveBeenCalledTimes(1);
  });

  it("keeps a loaded list when a refresh fails", async () => {
    getFriends.mockResolvedValueOnce(answer(2)).mockRejectedValue(failWith(503));
    await store().fetchFriends(1);
    await vi.advanceTimersByTimeAsync(5000);
    void store().refreshFriends();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(shown()).toEqual([[2, true]]);
  });

  it("shares one request between triggers in a row, but looks up who is online", async () => {
    getFriends.mockResolvedValue(answer(2));
    await store().fetchFriends(1);
    await store().refreshFriends();
    expect(getFriends).toHaveBeenCalledTimes(1);
    expect(hub.getBulkOnlineStatus).toHaveBeenCalledTimes(2);
  });

  it("remembers who came online before the list was there", async () => {
    getFriends.mockRejectedValueOnce(failWith(503)).mockResolvedValue(answer(2, 3));
    hub.getBulkOnlineStatus.mockRejectedValue(new Error("not connected"));
    void store().fetchFriends(1);
    hub.online(3);
    await vi.advanceTimersByTimeAsync(1100);
    expect(shown()).toEqual([[2, false], [3, true]]);
  });

  it("forgets everything when the user changes, including requests under way", async () => {
    let resolve = (_: unknown) => {};
    getFriends.mockReturnValue(new Promise((r) => { resolve = r; }) as any);
    const loading = store().fetchFriends(1);
    queryCache.clear();
    resolve(answer(2));
    await loading;
    expect(store().friends).toBeNull();
    await store().refreshFriends();
    expect(getFriends).toHaveBeenCalledTimes(1);
  });
});
