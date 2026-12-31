"use client";

import React, { useContext } from "react";
import Link from "next/link";
import { ChartPieIcon, ChevronRightIcon } from "@heroicons/react/24/solid";
import { playerStatsQuery, prefetchPageData } from "@/app/services/backend/queries";
import { useQuery } from "@/app/services/backend/useQuery";
import styles from "../../styles/dashboard.module.scss";
import { UserContext } from "../userProvider/userProvider";

/** One line about the player's form. Everything else is on the statistics page. */
export default function StatsLink() {
  const userId = useContext(UserContext)?.user?.id;
  const { data: stats } = useQuery(userId ? playerStatsQuery(userId) : null);
  if (!stats || stats.totalMatches === 0) return null;

  const prefetchData = () => prefetchPageData("/statistics", userId);
  return (
    <Link
      href="/statistics"
      className={`${styles.card} ${styles.stats}`}
      onMouseEnter={prefetchData}
      onFocus={prefetchData}
      onTouchStart={prefetchData}
    >
      <ChartPieIcon aria-hidden="true" className={styles.statsIcon} />
      <span className={styles.statsValues}>
        <span><b>{stats.overallAverage.toFixed(1)}</b> average</span>
        <span><b>{stats.winRate.toFixed(0)} %</b> won</span>
        {stats.currentWinStreak > 1 && <span className={styles.streak}><b>{stats.currentWinStreak}</b> wins in a row</span>}
      </span>
      <span className={styles.statsMore}>Statistics</span>
      <ChevronRightIcon aria-hidden="true" className={styles.chevron} />
    </Link>
  );
}
