"use client";

import React, { useContext, useEffect } from "react";
import dynamic from "next/dynamic";
import { activityQuery } from "@/app/services/backend/queries";
import { useQuery } from "@/app/services/backend/useQuery";
import { ActivityDay } from "@/app/utils/types";
import { UserContext } from "../userProvider/userProvider";
import styles from "../../styles/statistics.module.scss";

const NO_ACTIVITY: ActivityDay[] = [];

const Skeleton = () => <div className={styles.skeleton} style={{ height: 130 }} />;

const loadHeatmap = () => import("./activityHeatmap");
const ActivityHeatmap = dynamic(loadHeatmap, { ssr: false, loading: Skeleton });

export default function ActivityGraph({ userId }: { userId?: number }) {
  const context = useContext(UserContext);
  const playerId = userId ?? context?.user?.id;
  const { data: activity, loading } = useQuery(playerId ? activityQuery(playerId) : null);

  // Get the code while the data is loading, not after it.
  useEffect(() => {
    loadHeatmap().catch(() => {});
  }, []);

  if (loading) return <Skeleton />;

  return <ActivityHeatmap activity={activity ?? NO_ACTIVITY} />;
}
