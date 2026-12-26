import {
  ActivityDay,
  MatchDetail,
  MatchHistoryEntry,
  OpponentStatsEntry,
  PlayerStatsResponse,
  SegmentCount,
  User,
} from "../../utils/types";
import { coachQuery } from "./coachQueries";
import MatchService from "./matchService";
import PlayerService, { getApiErrorStatus } from "./playerService";
import { Query, queryCache } from "./queryCache";
import { trainingResultsQuery } from "./trainingQueries";

const matchService = new MatchService();
const playerService = new PlayerService();

/** Covers quick back-and-forth; older data is still shown while it is refreshed. */
const STALE_MS = 30_000;
/** A saved match never changes. */
const MATCH_DETAIL_STALE_MS = 60 * 60_000;

export const HISTORY_PAGE_SIZE = 10;

/** `null` when the player has not finished a match yet (the API answers 404). */
export const playerStatsQuery = (playerId: number): Query<PlayerStatsResponse | null> => ({
  key: `stats/${playerId}/summary`,
  staleTime: STALE_MS,
  fetch: async () => {
    try {
      return (await matchService.getPlayerStats(playerId)).data;
    } catch (error) {
      if (getApiErrorStatus(error) === 404) return null;
      throw error;
    }
  },
});

/** The newest matches; further pages are not cached. */
export const matchHistoryQuery = (playerId: number): Query<MatchHistoryEntry[]> => ({
  key: `stats/${playerId}/history`,
  staleTime: STALE_MS,
  fetch: async () => (await matchService.getMatchHistory(playerId, 1, HISTORY_PAGE_SIZE)).data ?? [],
});

export const opponentStatsQuery = (playerId: number): Query<OpponentStatsEntry[]> => ({
  key: `stats/${playerId}/opponents`,
  staleTime: STALE_MS,
  fetch: async () => (await matchService.getOpponentStats(playerId)).data ?? [],
});

export const activityQuery = (playerId: number): Query<ActivityDay[]> => ({
  key: `stats/${playerId}/activity`,
  staleTime: STALE_MS,
  fetch: async () => (await matchService.getActivityData(playerId)).data ?? [],
});

export type SegmentPeriod = "all" | "90" | "30";
export type SegmentMode = "all" | "x01" | "around-the-clock" | "double-training";

/** Darts per board segment, for the heatmap. */
export const segmentsQuery = (
  playerId: number,
  period: SegmentPeriod = "all",
  mode: SegmentMode = "all"
): Query<SegmentCount[]> => ({
  key: `stats/${playerId}/segments/${period}/${mode}`,
  staleTime: STALE_MS,
  fetch: async () =>
    (
      await matchService.getSegmentCounts(playerId, {
        days: period === "all" ? undefined : period,
        mode: mode === "all" ? undefined : mode,
      })
    ).data ?? [],
});

export const matchDetailQuery = (matchId: number): Query<MatchDetail> => ({
  key: `match/${matchId}`,
  staleTime: MATCH_DETAIL_STALE_MS,
  fetch: async () => (await matchService.getMatchDetail(matchId)).data,
});

export const playerQuery = (playerId: number): Query<NonNullable<User>> => ({
  key: `player/${playerId}`,
  staleTime: STALE_MS,
  fetch: async () => (await playerService.getById<User>(playerId)).data,
});

/**
 * Loads what the page behind `path` shows, e.g. when its navigation entry is hovered.
 * Cheap to call repeatedly: fresh or already running requests are not sent again.
 */
export function prefetchPageData(path: string, userId: number | undefined): void {
  const pathname = path.split("?")[0];
  const friendId = /^\/profile\/(\d+)$/.exec(pathname)?.[1];
  if (friendId) {
    const id = Number(friendId);
    [playerQuery(id), playerStatsQuery(id), activityQuery(id), segmentsQuery(id)].forEach((q) => queryCache.prefetch(q));
    return;
  }

  if (userId === undefined) return;
  const queries: Record<string, Query<unknown>[]> = {
    "/": [playerStatsQuery(userId), matchHistoryQuery(userId)],
    "/profile": [playerStatsQuery(userId), activityQuery(userId)],
    "/statistics": [
      playerStatsQuery(userId),
      opponentStatsQuery(userId),
      activityQuery(userId),
      segmentsQuery(userId),
      matchHistoryQuery(userId),
      coachQuery(userId),
    ],
    "/training": [coachQuery(userId), trainingResultsQuery(userId)],
  };
  queries[pathname]?.forEach((q) => queryCache.prefetch(q));
}

/** The game server announces the result before the match is saved, so ask again a bit later. */
const MATCH_SAVED_AFTER_MS = 5_000;

/** Call when a match ended: statistics, history and activity of all players are outdated. */
export function refreshAfterMatch(): void {
  queryCache.invalidate("stats");
  setTimeout(() => queryCache.invalidate("stats"), MATCH_SAVED_AFTER_MS);
}
