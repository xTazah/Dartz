"use client";

import React, { useState } from "react";
import styles from "../../styles/matchHistory.module.scss";
import MatchService from "@/app/services/backend/matchService";
import { HISTORY_PAGE_SIZE, matchHistoryQuery } from "@/app/services/backend/queries";
import { useQuery } from "@/app/services/backend/useQuery";
import { MatchHistoryEntry } from "@/app/utils/types";
import HistoryItem from "./historyItem";
import { ArrowPathIcon } from "@heroicons/react/24/solid";
import { ClockIcon } from "@heroicons/react/24/outline";

const NO_MATCHES: MatchHistoryEntry[] = [];

/** Pages after the first; only valid as long as the first page is still `firstPage`. */
interface OlderMatches {
  firstPage: MatchHistoryEntry[];
  matches: MatchHistoryEntry[];
  page: number;
  hasMore: boolean;
}

interface HistoryListProps {
  playerId?: number;
  compact?: boolean; // For dashboard embed
  limit?: number; // Max items for dashboard, at most one page
}

export default function HistoryList({
  playerId,
  compact = false,
  limit,
}: HistoryListProps) {
  const { data, loading } = useQuery(playerId ? matchHistoryQuery(playerId) : null);
  const firstPage = data ?? NO_MATCHES;
  const [older, setOlder] = useState<OlderMatches | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  // A newly finished match shifts all pages, so older ones have to be loaded again.
  const current = older?.firstPage === firstPage ? older : null;
  const hasMore = current?.hasMore ?? firstPage.length === HISTORY_PAGE_SIZE;
  const history = limit
    ? firstPage.slice(0, limit)
    : [...firstPage, ...(current?.matches ?? NO_MATCHES)];

  const loadMore = async () => {
    if (!playerId || loadingMore) return;

    setLoadingMore(true);
    const page = (current?.page ?? 1) + 1;
    try {
      const res = await new MatchService().getMatchHistory(playerId, page, HISTORY_PAGE_SIZE);
      const next: MatchHistoryEntry[] = res.data ?? [];
      setOlder({
        firstPage,
        matches: [...(current?.matches ?? NO_MATCHES), ...next],
        page,
        hasMore: next.length === HISTORY_PAGE_SIZE,
      });
    } catch (err) {
      console.error("Failed to load more history:", err);
    } finally {
      setLoadingMore(false);
    }
  };

  if (loading) {
    return (
      <div className={`${styles.list} ${compact ? styles.compact : ""}`}>
        {[1, 2, 3].map((i) => (
          <div key={i} className={styles.loadingSkeleton} />
        ))}
      </div>
    );
  }

  if (history.length === 0) {
    return (
      <div className={styles.emptyHistory}>
        <ClockIcon className={styles.emptyHistoryIcon} />
        <span>No matches played yet</span>
      </div>
    );
  }

  return (
    <div className={`${styles.historySection} ${compact ? styles.compact : ""}`}>
      <div className={styles.list}>
        {history.map((match) => (
          <HistoryItem key={match.matchId} match={match} playerId={playerId!} />
        ))}
      </div>

      {!compact && hasMore && (
        <button
          className={styles.loadMoreButton}
          onClick={loadMore}
          disabled={loadingMore}
        >
          {loadingMore ? (
            <>
              <ArrowPathIcon className="w-4 h-4 animate-spin" />
              Loading...
            </>
          ) : (
            "Load more"
          )}
        </button>
      )}
    </div>
  );
}
