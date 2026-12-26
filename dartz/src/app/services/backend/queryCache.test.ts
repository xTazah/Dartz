import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Query, QueryCache } from "./queryCache";

/** A request that is answered by hand, to control the order of responses. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const query = <T>(key: string, fetch: () => Promise<T>, staleTime = 1000): Query<T> => ({ key, fetch, staleTime });

describe("QueryCache", () => {
  let cache: QueryCache;

  beforeEach(() => {
    vi.useFakeTimers();
    cache = new QueryCache();
  });
  afterEach(() => { vi.useRealTimers(); });

  it("serves fresh data without another request", async () => {
    const fetch = vi.fn(async () => "a");
    await cache.fetch(query("k", fetch));
    expect(await cache.fetch(query("k", fetch))).toBe("a");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("shares a running request", async () => {
    const answer = deferred<string>();
    const fetch = vi.fn(() => answer.promise);
    const both = Promise.all([cache.fetch(query("k", fetch)), cache.fetch(query("k", fetch))]);
    answer.resolve("a");
    expect(await both).toEqual(["a", "a"]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps old data readable while refreshing it", async () => {
    await cache.fetch(query("k", async () => "old"));
    vi.advanceTimersByTime(1000);
    const answer = deferred<string>();
    const refresh = cache.fetch(query("k", () => answer.promise));
    expect(cache.peek("k")?.data).toBe("old");
    answer.resolve("new");
    await refresh;
    expect(cache.peek("k")?.data).toBe("new");
  });

  it("does not store errors, and keeps the data it had", async () => {
    const fail = async () => { throw new Error("offline"); };
    await expect(cache.fetch(query("k", fail))).rejects.toThrow("offline");
    expect(cache.peek("k")).toBeUndefined();
    await cache.fetch(query("k", async () => "a"));
    vi.advanceTimersByTime(1000);
    await expect(cache.fetch(query("k", fail))).rejects.toThrow("offline");
    expect(cache.peek("k")?.data).toBe("a");
  });

  it("keeps the reference when a refresh brings the same data", async () => {
    const fetch = async () => [{ id: 1 }];
    await cache.fetch(query("k", fetch));
    const before = cache.peek("k")!.data;
    vi.advanceTimersByTime(1000);
    await cache.fetch(query("k", fetch));
    expect(cache.peek("k")!.data).toBe(before);
  });

  it("invalidates a key and everything below it, but not lookalikes", async () => {
    for (const key of ["stats/1", "stats/1/history", "stats/10"]) {
      await cache.fetch(query(key, async () => key));
    }
    const listener = vi.fn();
    cache.subscribe("stats/1/history", listener);
    cache.invalidate("stats/1");
    expect(cache.peek("stats/1")?.stale).toBe(true);
    expect(cache.peek("stats/1/history")).toMatchObject({ data: "stats/1/history", stale: true });
    expect(cache.peek("stats/10")?.stale).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("refetches invalidated data although it is recent", async () => {
    await cache.fetch(query("k", async () => "old"));
    cache.invalidate("k");
    expect(await cache.fetch(query("k", async () => "new"))).toBe("new");
    expect(cache.peek("k")?.stale).toBe(false);
  });

  it("treats an answer to a request from before the invalidation as outdated", async () => {
    const answer = deferred<string>();
    const early = cache.fetch(query("k", () => answer.promise));
    cache.invalidate("k");
    answer.resolve("old");
    await early;
    expect(cache.peek("k")).toMatchObject({ data: "old", stale: true });
  });

  it("does not let a late answer replace a newer one", async () => {
    const answer = deferred<string>();
    const early = cache.fetch(query("k", () => answer.promise));
    cache.invalidate("k");
    await cache.fetch(query("k", async () => "new"));
    answer.resolve("old");
    await early;
    expect(cache.peek("k")).toMatchObject({ data: "new", stale: false });
  });

  it("forgets everything on clear, including answers still under way", async () => {
    await cache.fetch(query("a", async () => "first user"));
    const answer = deferred<string>();
    const running = cache.fetch(query("b", () => answer.promise));
    const onClear = vi.fn();
    cache.onClear(onClear);
    cache.clear();
    answer.resolve("first user");
    await running;
    expect(cache.peek("a")).toBeUndefined();
    expect(cache.peek("b")).toBeUndefined();
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});
