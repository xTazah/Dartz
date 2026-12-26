"use client";

import React, { useContext } from "react";
import styles from "../../styles/statistics.module.scss";
import { playerStatsQuery } from "@/app/services/backend/queries";
import { useQuery } from "@/app/services/backend/useQuery";
import { UserContext } from "../userProvider/userProvider";

export default function Statistics() {
  const context = useContext(UserContext);
  const user = context?.user;

  const { data: stats, loading } = useQuery(user?.id ? playerStatsQuery(user.id) : null);

  if (loading) {
    return (
      <div className="flex justify-center items-center flex-col">
        <div
          className={
            styles.circle +
            " flex justify-center items-center flex-col mt-4 mb-4"
          }
        >
          <div className={styles.statLabel}>Games Played</div>
          <div className={styles.amount}>—</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-center items-center flex-col">
      <div
        className={
          styles.circle +
          " flex justify-center items-center flex-col mt-4 mb-4"
        }
      >
        <div className={styles.statLabel}>Games Played</div>
        <div className={styles.amount}>{stats?.totalMatches ?? 0}</div>
      </div>
      <div className="">
        <div className="flex justify-center items-center flex-col p-2">
          <div className={styles.statLabel}>Average</div>
          <div className={styles.amount2}>
            {stats?.overallAverage?.toFixed(1) ?? "—"}
          </div>
        </div>
        <div className="flex justify-center items-center flex-col p-2">
          <div className={styles.statLabel}>Win Rate</div>
          <div className={styles.amount2}>
            {stats ? `${stats.winRate.toFixed(0)} %` : "—"}
          </div>
        </div>
        <div className="flex justify-center items-center flex-col p-2">
          <div className={styles.statLabel}>Checkout %</div>
          <div className={styles.amount2}>
            {stats ? `${stats.checkoutRate.toFixed(0)} %` : "—"}
          </div>
        </div>
        <div className="flex justify-center items-center flex-col p-2">
          <div className={styles.statLabel}>Win Streak</div>
          <div className={styles.amount2}>
            {stats?.currentWinStreak ?? "—"} 🔥
          </div>
        </div>
      </div>
    </div>
  );
}
