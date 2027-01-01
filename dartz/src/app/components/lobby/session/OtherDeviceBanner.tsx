"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { VideoCameraIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { becomeCamera } from "@/app/components/camera/device/becomeCamera";
import { useLobbySession } from "@/app/utils/lobbySessionStore";
import styles from "@/app/styles/camera.module.scss";

/** The same account on a second device in the same lobby: most likely that is meant to be the camera. */
export default function OtherDeviceBanner({ lobbyId }: { lobbyId: string }) {
  const router = useRouter();
  const dismiss = () => useLobbySession.setState({ onOtherDevice: false });
  return (
    <div className={`${styles.hint} ${styles.otherDevice}`} role="status">
      <VideoCameraIcon className="w-5 h-5" aria-hidden="true" />
      <p>You&apos;re in this lobby on another device too. Should this one be the camera?</p>
      <button
        type="button"
        className={styles.smallButton}
        data-primary
        onClick={() => becomeCamera(lobbyId, router.push)}
      >
        Use as camera
      </button>
      <button type="button" className={styles.iconButton} onClick={dismiss} aria-label="No, play on this device">
        <XMarkIcon className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
