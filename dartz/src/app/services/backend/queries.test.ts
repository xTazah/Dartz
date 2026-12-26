import axios, { AxiosError, AxiosResponse } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PlayerService from "./playerService";
import { playerQuery, playerStatsQuery, prefetchPageData, refreshAfterMatch } from "./queries";
import { queryCache } from "./queryCache";

const respond = (data: unknown) => ({ data, status: 200 }) as AxiosResponse;
const failWith = (status: number) =>
  new AxiosError("failed", undefined, undefined, undefined, { status, data: "" } as AxiosResponse);

describe("queries", () => {
  const service = new PlayerService();

  beforeEach(() => {
    queryCache.clear();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(axios, "get").mockResolvedValue(respond({ id: 5 }));
    vi.spyOn(axios, "post").mockResolvedValue(respond({ id: 5 }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("treats 404 as a player without stats, other failures as errors", async () => {
    vi.mocked(axios.get).mockRejectedValueOnce(failWith(404));
    expect(await queryCache.fetch(playerStatsQuery(5))).toBeNull();
    vi.mocked(axios.get).mockRejectedValueOnce(failWith(500));
    await expect(queryCache.fetch(playerStatsQuery(6))).rejects.toThrow();
    expect(queryCache.peek(playerStatsQuery(6).key)).toBeUndefined();
  });

  it("requests what a page shows only once", () => {
    prefetchPageData("/statistics", 5);
    prefetchPageData("/statistics", 5);
    expect(axios.get).toHaveBeenCalledTimes(6);
    prefetchPageData("/lobby?mode=x01", 5);
    prefetchPageData("/", undefined);
    expect(axios.get).toHaveBeenCalledTimes(6);
    prefetchPageData("/profile/7", 5);
    expect(axios.get).toHaveBeenCalledTimes(10);
  });

  it.each(["login", "signup", "logout"] as const)("drops cached data on %s", async (action) => {
    await queryCache.fetch(playerQuery(5));
    await service[action]({});
    expect(queryCache.peek(playerQuery(5).key)).toBeUndefined();
  });

  it("keeps the cache when the session belongs to the same user, drops it otherwise", async () => {
    await service.login({});
    await queryCache.fetch(playerQuery(5));
    await service.getUserBySession();
    expect(queryCache.peek(playerQuery(5).key)).toBeDefined();
    vi.mocked(axios.post).mockResolvedValueOnce(respond({ id: 6 }));
    await service.getUserBySession();
    expect(queryCache.peek(playerQuery(5).key)).toBeUndefined();
  });

  it("outdates the public profile after editing it", async () => {
    await queryCache.fetch(playerQuery(5));
    await service.updateUserProfile(5, "p5", "", "new bio");
    expect(queryCache.peek(playerQuery(5).key)?.stale).toBe(true);
  });

  it("outdates stats when a match ends, and again once it is surely saved", async () => {
    vi.useFakeTimers();
    const { key } = playerStatsQuery(5);
    await queryCache.fetch(playerStatsQuery(5));
    refreshAfterMatch();
    expect(queryCache.peek(key)?.stale).toBe(true);
    await queryCache.fetch(playerStatsQuery(5));
    expect(queryCache.peek(key)?.stale).toBe(false);
    vi.advanceTimersByTime(5_000);
    expect(queryCache.peek(key)?.stale).toBe(true);
  });
});
