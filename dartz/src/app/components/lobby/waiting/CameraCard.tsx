"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import { VideoCameraIcon } from "@heroicons/react/24/solid";
import { cameraFor, cameraName, ownSeat, playersOf, playersOnDevice, whoseDarts } from "@/app/gameLogic/cameras";
import { usePreferences } from "@/app/utils/preferencesStore";
import type { Lobby } from "@/app/utils/types";
import camera from "@/app/styles/camera.module.scss";
import styles from "@/app/styles/lobby.module.scss";
import { cameraStatus } from "../../camera/boardStatus";
import CameraOffer from "../../camera/CameraOffer";
import { useCameraStore } from "../../camera/cameraStore";
import StatusPill from "../../camera/StatusPill";

const CameraGuide = dynamic(() => import("../../camera/guide/CameraGuide"), { ssr: false });

/** Says in one sentence who or what reads this device's darts, and is the way to change it. */
export default function CameraCard({ lobby, meId }: { lobby: Lobby; meId: number | undefined }) {
  const [guide, setGuide] = useState<"mode" | "connect" | null>(null);
  const setup = useCameraStore((s) => s.setup);
  const usesOwn = usePreferences((s) => s.cameraEnabled && s.inputMode === "camera") && setup !== null;

  const seat = ownSeat(lobby, meId);
  if (!seat) return null; // spectators have no darts
  const remote = cameraFor(lobby, seat);
  const here = whoseDarts(playersOnDevice(lobby, meId), meId);
  const [tone, status] = remote ? cameraStatus(remote) : (["good", ""] as const);

  return (
    <section className={styles.section} aria-labelledby="lobby-camera-title">
      <div className={styles.cameraCard}>
        <span className={styles.cameraIcon} data-on={!!remote || usesOwn}>
          <VideoCameraIcon aria-hidden="true" className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="lobby-camera-title" className={styles.cameraTitle}>
            {remote ? cameraName(remote, meId, "Your camera") : usesOwn ? "This device is the camera" : "Let a camera keep score"}
            {!usesOwn && <span className={camera.beta}>Beta</span>}
          </h3>
          <p className={styles.cameraText}>
            {remote
              ? `Reads ${whoseDarts(playersOf(lobby, remote.id), meId)}.`
              : usesOwn
              ? `${setup.mode === "handheld" ? "Point it at the board after each throw." : "It watches the board."} It reads ${here}.`
              : "With your phone in the hand, or a second one on a stand."}
          </p>
          {remote && <StatusPill tone={tone}>{status}</StatusPill>}
        </div>
        <button type="button" className={styles.rowButton} onClick={() => setGuide(remote ? "connect" : "mode")}>
          {remote || usesOwn ? "Change" : "Set up"}
        </button>
      </div>
      <CameraOffer lobby={lobby} />
      {guide && <CameraGuide startAt={guide} lobby={lobby} onClose={() => setGuide(null)} />}
    </section>
  );
}
