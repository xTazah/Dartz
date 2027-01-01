"use client";

import React, { useContext, useEffect, useRef, useState } from "react";
import { Cog6ToothIcon } from "@heroicons/react/24/outline";
import { cameraName, ownSeat, resumeAfter } from "@/app/gameLogic/cameras";
import { connectionId, getCameraPicture, listenToCameraPicture } from "@/app/services/gameServer/cameraService";
import type { BoardView } from "@/app/vision/types";
import { playSound } from "@/app/utils/feedback";
import { rejoinLobby, useLobbySession } from "@/app/utils/lobbySessionStore";
import { usePreferences } from "@/app/utils/preferencesStore";
import type { LobbyCamera } from "@/app/utils/types";
import { dartLabel, MAX_DARTS } from "@/app/components/lobby/game/turn";
import { UserContext } from "@/app/components/userProvider/userProvider";
import styles from "@/app/styles/camera.module.scss";
import { boardViewFromDataUrl } from "./boardImage";
import { boardStatus, cameraStatus } from "./boardStatus";
import { fromReport, placedAt } from "./cameraDart";
import type { StageProps } from "./CameraStage";
import { useWakeLock } from "./useWakeLock";
import BoardPhoto from "./BoardPhoto";
import StageBar from "./StageBar";
import StatusPill, { StatusTone } from "./StatusPill";

const FLASH_MS = 1400;

/** The darts come from another device that joined the lobby as the camera. They are checked and confirmed here. */
export default function RemoteStage({
  camera,
  darts,
  active,
  waiting,
  paused,
  turnKey,
  onAddDart,
  onReplaceDart,
  onCleared,
  onHelp,
}: StageProps & { camera: LobbyCamera }) {
  const user = useContext(UserContext)?.user ?? null;
  const autoConfirm = usePreferences((s) => s.cameraAutoConfirm);
  const lobbyId = useLobbySession((s) => s.lobby?.id);
  const seen = useLobbySession((s) => s.cameraSeen);
  // With the game open on two devices of the same account, only one of them may submit the turn.
  const isSeatDevice = useLobbySession((s) => {
    const seat = s.lobby && ownSeat(s.lobby, user?.id)?.connectionId;
    return !seat || seat === connectionId();
  });
  const [photo, setPhoto] = useState<BoardView | null>(null);
  const [flash, setFlash] = useState<{ id: number; label: string } | null>(null);

  // Nobody touches this device while playing hands-free.
  useWakeLock(true);

  // ---------- darts ----------

  const handle = (event: LobbyCamera["events"][number]) => {
    if (event.turn !== turnKey) return;
    if (event.type === "cleared") return onCleared();
    if (waiting) return playSound("attention");
    if (darts.length >= MAX_DARTS) return;
    onAddDart(fromReport(event));
    setFlash({ id: event.seq, label: dartLabel(event.score, event.multiplier) });
  };
  const handleRef = useRef(handle);
  handleRef.current = handle;

  const dartCount = darts.length;
  const listening = active && !paused && isSeatDevice;
  useEffect(() => {
    if (!listening) return;
    if (seen?.cameraId !== camera.id) {
      const seq = resumeAfter(camera.events, turnKey, dartCount);
      useLobbySession.setState({ cameraSeen: { cameraId: camera.id, seq } });
      return;
    }
    const next = camera.events.find((e) => e.seq > seen.seq);
    if (!next) return;
    // One at a time, each after the game has dealt with the one before: several
    // arrive at once when this device was asleep or offline.
    const timer = setTimeout(() => {
      useLobbySession.setState({ cameraSeen: { cameraId: camera.id, seq: next.seq } });
      handleRef.current(next);
    }, 0);
    return () => clearTimeout(timer);
  }, [listening, camera, seen, dartCount, turnKey]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(t);
  }, [flash]);

  // ---------- picture ----------

  const { id: cameraId, connected } = camera;
  useEffect(() => {
    if (!lobbyId) return;
    let latest = 0;
    const show = (picture: string) => {
      const turn = ++latest;
      boardViewFromDataUrl(picture)
        .then((view) => turn === latest && setPhoto(view))
        .catch(() => {});
    };
    const stop = listenToCameraPicture((from, picture) => from === cameraId && show(picture));
    getCameraPicture(lobbyId, cameraId)
      .then((picture) => picture && latest === 0 && show(picture))
      .catch(() => {});
    return () => {
      latest = Infinity;
      stop();
    };
  }, [lobbyId, cameraId, connected]);

  // ---------- view ----------

  const [tone, text]: [StatusTone, string] = !isSeatDevice
    ? ["warn", "Your other device takes the darts"]
    : waiting
    ? ["warn", "Check your last turn first"]
    : camera.connected && camera.status === "ready"
    ? active
      ? boardStatus("ready", darts.length, camera.dartsInBoard, autoConfirm)
      : ["good", "Camera is ready for your next turn"]
    : cameraStatus(camera);
  const name = cameraName(camera, user?.id, "Your camera");

  return (
    <div className={`${styles.stage} ${active ? "" : styles.stageCompact}`}>
      {active && (
        <div className={styles.viewport}>
          <BoardPhoto
            view={photo}
            wires={!photo}
            darts={darts}
            onMove={(i, p) => onReplaceDart(i, placedAt(p))}
            onAdd={darts.length < MAX_DARTS ? (p) => onAddDart(placedAt(p)) : undefined}
          />
          {flash && (
            <span key={flash.id} className={styles.flash} aria-hidden="true">
              {flash.label}
            </span>
          )}
        </div>
      )}

      <StageBar>
        <StatusPill tone={tone}>{text}</StatusPill>
        {!isSeatDevice && (
          <button type="button" className={styles.smallButton} onClick={() => void rejoinLobby(user)}>
            Use this one
          </button>
        )}
        <button type="button" className={styles.smallButton} onClick={onHelp} aria-label={`${name}: change or stop using it`}>
          <Cog6ToothIcon className="w-4 h-4" aria-hidden="true" />
          Camera
        </button>
      </StageBar>
      {active && camera.connected && darts.length > 0 && (
        <p className={styles.stageHint}>Wrong? Drag a dart on the picture, or tap to add one.</p>
      )}
      {active && !camera.connected && (
        <p className={styles.stageHint}>Open the camera page on the other device again, or switch to Board or Number pad.</p>
      )}
    </div>
  );
}
