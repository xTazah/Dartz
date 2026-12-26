import React from "react";
import styles from "@/app/styles/camera.module.scss";

export type StatusTone = "good" | "busy" | "warn";

const TONE = { good: styles.statusGood, busy: styles.statusBusy, warn: styles.statusWarn };

export default function StatusPill({ tone, children }: { tone: StatusTone; children: React.ReactNode }) {
  return (
    <p className={`${styles.status} ${TONE[tone]}`} role="status">
      <span className={styles.statusDot} aria-hidden="true" />
      {children}
    </p>
  );
}
