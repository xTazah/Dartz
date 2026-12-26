"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Query, queryCache } from "./queryCache";

interface QueryResult<T> {
  /** Last known data; may be outdated while a refresh is running. */
  data: T | undefined;
  /** Nothing to show yet. Stays false during background refreshes. */
  loading: boolean;
  /** Set only if there is no data to show instead. */
  error: unknown;
}

/** Shows cached data at once and refreshes it in the background. `null` waits. */
export function useQuery<T>(query: Query<T> | null): QueryResult<T> {
  const key = query?.key ?? null;

  const subscribe = useCallback(
    (listener: () => void) => (key === null ? () => {} : queryCache.subscribe(key, listener)),
    [key]
  );
  const entry = useSyncExternalStore(
    subscribe,
    () => (key === null ? undefined : queryCache.peek<T>(key)),
    () => undefined
  );
  const [failure, setFailure] = useState<{ key: string; error: unknown } | null>(null);

  // A new object for every invalidation, so each one triggers its own refetch.
  const outdatedEntry = entry?.stale ? entry : null;
  useEffect(() => {
    if (!query) return;
    let active = true;
    queryCache.fetch(query).catch((error) => {
      if (active) setFailure({ key: query.key, error });
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key identifies the query; `outdatedEntry` refetches after an invalidation
  }, [key, outdatedEntry]);

  const error = !entry && failure?.key === key ? failure?.error : undefined;
  return { data: entry?.data, loading: !entry && error === undefined, error };
}
