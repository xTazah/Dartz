"use client";

import React, { useContext, useEffect } from "react";
import dynamic from "next/dynamic";
import { UserContext } from "../userProvider/userProvider";
import styles from "@/app/styles/statistics.module.scss";

const Skeleton = () => <div className={styles.skeleton} style={{ height: 320 }} />;

const loadView = () => import("./boardHeatmapView");
const BoardHeatmapView = dynamic(loadView, { ssr: false, loading: Skeleton });

/** Where the player's darts land. Shows the signed-in player unless `userId` is given. */
export default function BoardHeatmap({ userId }: { userId?: number }) {
  const context = useContext(UserContext);
  const playerId = userId ?? context?.user?.id;

  // Get the code before it is needed.
  useEffect(() => {
    loadView().catch(() => {});
  }, []);

  return playerId ? <BoardHeatmapView key={playerId} playerId={playerId} /> : <Skeleton />;
}
