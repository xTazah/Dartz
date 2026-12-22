"use client";

import React from "react";
import { EyeIcon } from "@heroicons/react/24/outline";
import { ConnectedPlayer } from "@/app/utils/types";
import styles from "@/app/styles/game.module.scss";

export default function SpectatorsBar({ spectators }: { spectators: ConnectedPlayer[] }) {
  const watching = spectators.filter((s) => s.connected);
  if (watching.length === 0) return null;
  return (
    <aside className={styles.spectators} aria-label="Spectators">
      <EyeIcon className="w-4 h-4" aria-hidden="true" />
      <span>{watching.length} watching:</span>
      {watching.map((s) => (
        <span key={s.user?.id} className={styles.spectatorName}>
          {s.user?.username}
        </span>
      ))}
    </aside>
  );
}
