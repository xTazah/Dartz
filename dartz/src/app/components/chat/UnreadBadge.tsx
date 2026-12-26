import React from "react";
import styles from "./chat.module.scss";

/** Sits on the corner of a button, which has to name the count in its label. */
export default function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className={styles.badge} aria-hidden="true">
      {count > 99 ? "99+" : count}
    </span>
  );
}
