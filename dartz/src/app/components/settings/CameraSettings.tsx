"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { isCameraSupported, useCameraStore } from "@/app/components/camera/cameraStore";
import { usePreferences } from "@/app/utils/preferencesStore";
import camera from "@/app/styles/camera.module.scss";
import styles from "@/app/styles/settings.module.scss";
import { SettingRow, Switch } from "./controls";

const CameraGuide = dynamic(() => import("@/app/components/camera/guide/CameraGuide"), { ssr: false });

const MODE_LABEL = { mounted: "Camera in a fixed place", handheld: "Phone in hand" };

export default function CameraSettings() {
  const enabled = usePreferences((s) => s.cameraEnabled);
  const autoConfirm = usePreferences((s) => s.cameraAutoConfirm);
  const setPreference = usePreferences((s) => s.setPreference);
  const setup = useCameraStore((s) => s.setup);
  const [supported, setSupported] = useState(true);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => setSupported(isCameraSupported()), []);

  const toggle = (on: boolean) => {
    // Without a setup there is nothing to switch on yet; the guide does it at its end.
    if (on && !setup) return setGuideOpen(true);
    setPreference("cameraEnabled", on);
    if (!on && usePreferences.getState().inputMode === "camera") setPreference("inputMode", "dartboard");
  };

  return (
    <section className={styles.settingsSection} aria-labelledby="sec-camera">
      <h2 className={styles.sectionTitle} id="sec-camera">Camera scoring</h2>
      <p className={styles.sectionDescription}>
        Reads the darts off your real board with a webcam or your phone. The video never leaves the device with the camera.
      </p>

      <SettingRow
        label="Use the camera"
        scope="device"
        hint={supported ? "Adds Camera next to the board and number pad in games." : "This browser can't use a camera."}
      >
        {({ labelId, hintId }) => (
          <Switch checked={enabled} onChange={toggle} labelledBy={labelId} describedBy={hintId} disabled={!supported} />
        )}
      </SettingRow>

      {enabled && setup?.mode === "mounted" && (
        <SettingRow label="Hands-free turns" scope="device" hint="Pulling your three darts out confirms the turn.">
          {({ labelId, hintId }) => (
            <Switch
              checked={autoConfirm}
              onChange={(v) => setPreference("cameraAutoConfirm", v)}
              labelledBy={labelId}
              describedBy={hintId}
            />
          )}
        </SettingRow>
      )}

      {setup && (
        <SettingRow label="Your setup" hint={MODE_LABEL[setup.mode]}>
          {() => (
            <div className={styles.buttonRow}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a data URL, nothing to optimise */}
              <img src={setup.emptyBoard} alt="Your board as the camera sees it" className={camera.setupThumb} />
              <button type="button" className={camera.smallButton} onClick={() => setGuideOpen(true)}>
                Replay the guide
              </button>
            </div>
          )}
        </SettingRow>
      )}

      {guideOpen && <CameraGuide onClose={() => setGuideOpen(false)} />}
    </section>
  );
}
