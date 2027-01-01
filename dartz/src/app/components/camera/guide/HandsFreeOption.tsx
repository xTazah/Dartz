"use client";

import React from "react";
import { usePreferences } from "@/app/utils/preferencesStore";
import { Switch } from "@/app/components/settings/controls";
import styles from "@/app/styles/camera.module.scss";

export default function HandsFreeOption() {
  const autoConfirm = usePreferences((s) => s.cameraAutoConfirm);
  const setPreference = usePreferences((s) => s.setPreference);
  return (
    <div className={styles.option}>
      <div>
        <strong id="auto-confirm">Hands-free turns</strong>
        <p id="auto-confirm-hint">Pulling your three darts out confirms the turn.</p>
      </div>
      <Switch
        checked={autoConfirm}
        onChange={(v) => setPreference("cameraAutoConfirm", v)}
        labelledBy="auto-confirm"
        describedBy="auto-confirm-hint"
      />
    </div>
  );
}
