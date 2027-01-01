"use client";

import React, { useContext, useState } from "react";
import { VideoCameraIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { cameraName, cameraOnOffer, playersOnDevice, whoseDarts } from "@/app/gameLogic/cameras";
import { attachCamera } from "@/app/services/gameServer/cameraService";
import type { Lobby } from "@/app/utils/types";
import { UserContext } from "@/app/components/userProvider/userProvider";
import styles from "@/app/styles/camera.module.scss";

/**
 * A device joined as a camera and it isn't clear for whom: it is signed in with an
 * account that doesn't play here. Gone as soon as somebody uses it.
 */
export default function CameraOffer({ lobby }: { lobby: Lobby }) {
  const meId = useContext(UserContext)?.user?.id;
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const camera = cameraOnOffer(lobby, meId);
  if (!camera || camera.id === dismissed) return null;

  const use = async () => {
    setBusy(true);
    await attachCamera(lobby.id, camera.id);
    setBusy(false);
  };

  const asked = meId !== undefined && camera.requests?.includes(meId);
  return (
    <div className={styles.hint} role="status">
      <VideoCameraIcon className="w-5 h-5" aria-hidden="true" />
      <p>
        <strong>{cameraName(camera, meId)}</strong> is connected.{" "}
        {asked
          ? "Now tap Allow on it."
          : `Is it at your board? Then it can read ${whoseDarts(playersOnDevice(lobby, meId), meId)}.`}
      </p>
      {!asked && (
        <button type="button" className={styles.smallButton} data-primary onClick={use} disabled={busy}>
          Use it
        </button>
      )}
      <button type="button" className={styles.iconButton} onClick={() => setDismissed(camera.id)} aria-label="Not at my board">
        <XMarkIcon className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
