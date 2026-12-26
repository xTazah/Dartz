/** A cacheable read. Everyone asking for the same key shares one request and one result. */
export interface Query<T> {
  /** Slash separated, so `invalidate("stats/5")` covers everything below it. */
  key: string;
  fetch: () => Promise<T>;
  /** How long a result is served without asking the server again. */
  staleTime: number;
}

/** Never mutated, only replaced, so it can be compared by reference. */
export interface CacheEntry<T> {
  readonly data: T;
  readonly updatedAt: number;
  /** Outdated by a mutation: still shown, but refetched whatever its age. */
  readonly stale: boolean;
}

interface PendingRequest {
  id: number;
  promise: Promise<unknown>;
}

/**
 * In-memory stale-while-revalidate cache for API reads. Failed requests are never
 * stored. It holds one user's data at a time: clear() has to run when the user changes.
 */
export class QueryCache {
  private entries = new Map<string, CacheEntry<unknown>>();
  private pending = new Map<string, PendingRequest>();
  private listeners = new Map<string, Set<() => void>>();
  private clearListeners = new Set<() => void>();
  private lastRequestId = 0;
  /** Newest request whose result was stored, per key. */
  private storedRequestIds = new Map<string, number>();
  private generation = 0;

  /** The current entry, however old it is. */
  peek<T>(key: string): CacheEntry<T> | undefined {
    return this.entries.get(key) as CacheEntry<T> | undefined;
  }

  /** Resolves from the cache while fresh, otherwise joins or starts a request. */
  fetch<T>(query: Query<T>): Promise<T> {
    const { key, staleTime } = query;
    const entry = this.peek<T>(key);
    if (entry && !entry.stale && Date.now() - entry.updatedAt < staleTime) {
      return Promise.resolve(entry.data);
    }

    const running = this.pending.get(key);
    if (running) return running.promise as Promise<T>;

    const id = ++this.lastRequestId;
    const generation = this.generation;
    const promise = query.fetch().then(
      (data) => {
        if (generation === this.generation) this.store(key, id, data);
        return data;
      },
      (error) => {
        if (this.pending.get(key)?.id === id) this.pending.delete(key);
        throw error;
      }
    );
    this.pending.set(key, { id, promise });
    return promise;
  }

  /** Loads into the cache ahead of time. A failure surfaces when the data is really needed. */
  prefetch(query: Query<unknown>): void {
    this.fetch(query).catch(() => {});
  }

  /** Marks `prefix` and everything below it outdated; mounted readers refetch right away. */
  invalidate(prefix: string): void {
    const matches = (key: string) => key === prefix || key.startsWith(`${prefix}/`);

    // A running request may have been answered before the mutation: detach it, so
    // the next fetch starts over and the late answer is stored as outdated.
    Array.from(this.pending.keys()).filter(matches).forEach((key) => this.pending.delete(key));

    Array.from(this.entries.entries()).forEach(([key, entry]) => {
      if (!matches(key)) return;
      this.entries.set(key, { ...entry, stale: true });
      this.notify(key);
    });
  }

  /**
   * Forgets everything, including requests still under way. Readers are not notified:
   * they belong to the user who just left and must not refetch.
   */
  clear(): void {
    this.generation++;
    this.entries.clear();
    this.pending.clear();
    this.storedRequestIds.clear();
    this.clearListeners.forEach((listener) => listener());
  }

  subscribe(key: string, listener: () => void): () => void {
    const listeners = this.listeners.get(key) ?? new Set<() => void>();
    this.listeners.set(key, listeners.add(listener));
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && this.listeners.get(key) === listeners) this.listeners.delete(key);
    };
  }

  /** For user data kept outside this cache that has to go at the same time. */
  onClear(listener: () => void): () => void {
    this.clearListeners.add(listener);
    return () => { this.clearListeners.delete(listener); };
  }

  private store(key: string, id: number, data: unknown): void {
    const current = this.pending.get(key)?.id === id;
    if (current) this.pending.delete(key);
    if (id < (this.storedRequestIds.get(key) ?? 0)) return; // a newer answer is already in

    const previous = this.entries.get(key);
    this.storedRequestIds.set(key, id);
    this.entries.set(key, {
      // Keeping the old reference when nothing changed saves readers a render.
      data: previous && isSameJson(previous.data, data) ? previous.data : data,
      updatedAt: Date.now(),
      stale: !current,
    });
    this.notify(key);
  }

  private notify(key: string): void {
    this.listeners.get(key)?.forEach((listener) => listener());
  }
}

function isSameJson(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

/** Shared by the whole app. Only filled in the browser, never while rendering on the server. */
export const queryCache = new QueryCache();
