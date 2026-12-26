import React from "react";
import { QuestionMarkCircleIcon } from "@heroicons/react/24/outline";
import styles from "@/app/styles/camera.module.scss";

/** Status and actions below the camera picture. */
export default function StageBar({ children, onHelp }: { children: React.ReactNode; onHelp?: () => void }) {
  return (
    <div className={styles.stageBar}>
      {children}
      {onHelp && (
        <button type="button" className={styles.iconButton} onClick={onHelp} aria-label="Replay the camera guide" title="Camera guide">
          <QuestionMarkCircleIcon className="w-6 h-6" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
