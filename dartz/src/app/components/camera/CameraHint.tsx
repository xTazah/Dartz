"use client";

import React, { useEffect, useState } from "react";
import { CameraIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { usePreferences } from "@/app/utils/preferencesStore";
import styles from "@/app/styles/camera.module.scss";
import { isCameraSupported } from "./cameraStore";

/** Mentions camera scoring once in the game, until it is set up or waved away. */
export default function CameraHint({ onSetup }: { onSetup: () => void }) {
  const visible = usePreferences((s) => !s.cameraEnabled && !s.cameraHintDismissed);
  const setPreference = usePreferences((s) => s.setPreference);
  const [supported, setSupported] = useState(false);
  useEffect(() => setSupported(isCameraSupported()), []);

  if (!visible || !supported) return null;
  return (
    <div className={styles.hint}>
      <CameraIcon className="w-5 h-5" aria-hidden="true" />
      <p>Playing on a real board? Your camera can keep score.</p>
      <button type="button" className={styles.smallButton} onClick={onSetup}>
        Set up
      </button>
      <button
        type="button"
        className={styles.iconButton}
        onClick={() => setPreference("cameraHintDismissed", true)}
        aria-label="Don't show this again"
      >
        <XMarkIcon className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
