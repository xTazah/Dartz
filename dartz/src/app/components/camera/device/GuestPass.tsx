"use client";

import React, { useEffect, useState } from "react";
import { getCameraPass } from "@/app/services/gameServer/cameraPass";
import { startGuest } from "@/app/services/gameServer/signalRClient";
import styles from "@/app/styles/cameraDevice.module.scss";
import CameraCodeForm from "./CameraCodeForm";

interface GuestPassProps {
  lobbyId: string;
  children: (cameraId: string) => React.ReactNode;
}

/** Gets a device without an account into a lobby, where it can be the camera and nothing else. */
export default function GuestPass({ lobbyId, children }: GuestPassProps) {
  const [cameraId, setCameraId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    let endGuest: (() => void) | undefined;
    getCameraPass(lobbyId)
      .then((pass) => {
        if (stale) return;
        if (!pass) return setError(`There is no lobby with the code ${lobbyId.toUpperCase()}.`);
        endGuest = startGuest(pass.token);
        setCameraId(pass.cameraId);
      })
      .catch(() => !stale && setError("Could not reach the game server. Please try again."));
    return () => {
      stale = true;
      endGuest?.();
    };
  }, [lobbyId]);

  if (error) return <CameraCodeForm signedIn={false} error={error} initialCode={lobbyId.toUpperCase()} />;
  if (!cameraId) {
    return (
      <div className={styles.screen}>
        <p className={styles.message}>Connecting to the lobby…</p>
      </div>
    );
  }
  return <>{children(cameraId)}</>;
}
