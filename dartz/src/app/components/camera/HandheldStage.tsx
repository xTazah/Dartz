"use client";

import React, { useEffect, useState } from "react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import type { BoardView } from "@/app/vision/types";
import { vibrate } from "@/app/utils/feedback";
import { dartLabel, MAX_DARTS } from "@/app/components/lobby/game/turn";
import styles from "@/app/styles/camera.module.scss";
import { boardAdvice } from "./advice";
import { placedAt } from "./cameraDart";
import type { CameraSetup } from "./cameraStore";
import type { StageProps } from "./CameraStage";
import { useCameraStream } from "./useCameraStream";
import { useDartReader } from "./useDartReader";
import { useVision } from "./useVision";
import BoardPhoto from "./BoardPhoto";
import CameraErrorCard from "./CameraErrorCard";
import CameraViewport from "./CameraViewport";
import StageBar from "./StageBar";
import StatusPill from "./StatusPill";

/** Point the phone at the board after the throw: it reads the darts as soon as it is held still. */
export default function HandheldStage({
  setup,
  darts,
  active,
  paused,
  turnKey,
  onAddDart,
  onReplaceDart,
  onSetDarts,
  onSetup,
  onHelp,
}: StageProps & { setup: CameraSetup }) {
  const [photo, setPhoto] = useState<BoardView | null>(null);

  // Every turn starts at the viewfinder.
  useEffect(() => setPhoto(null), [turnKey]);

  const vision = useVision();
  // Stays on while a photo is reviewed, so that "Again" is instant.
  const stream = useCameraStream({ enabled: active && !paused, deviceId: setup.deviceId, deviceLabel: setup.deviceLabel });
  const { detection, reading, requested, request } = useDartReader({
    stream,
    vision,
    enabled: active && !paused && !photo,
    emptyBoard: setup.emptyBoard,
    autoAccept: MAX_DARTS,
    onAccept: ({ darts: read, view }) => {
      setPhoto(view);
      onSetDarts(read);
      vibrate([20, 40, 20]);
    },
  });

  if (!active) return null;
  if (stream.error) return <CameraErrorCard error={stream.error} onRetry={stream.retry} />;

  const advice = boardAdvice(detection);
  const count = reading?.darts.length ?? 0;
  const again = () => {
    setPhoto(null);
    onSetDarts([]);
  };

  return (
    <div className={styles.stage}>
      <CameraViewport
        stream={stream}
        homography={detection?.homography}
        locked={advice.ok}
        pins={
          advice.ok && reading
            ? reading.darts.map((d) => ({ position: d.position, label: dartLabel(d.hit.score, d.hit.multiplier) }))
            : []
        }
      >
        {photo && (
          <div className={styles.photoCover}>
            <BoardPhoto
              view={photo}
              darts={darts}
              onMove={(i, p) => onReplaceDart(i, placedAt(p))}
              onAdd={darts.length < MAX_DARTS ? (p) => onAddDart(placedAt(p)) : undefined}
            />
          </div>
        )}
        {!photo && (
          <button
            type="button"
            className={`${styles.shutter} ${requested ? styles.shutterBusy : ""}`}
            onClick={request}
            disabled={!advice.ok || requested}
            aria-label="Read the darts now"
          >
            <span>{count > 0 ? count : ""}</span>
          </button>
        )}
      </CameraViewport>

      <StageBar onHelp={onHelp}>
        {photo ? (
          <StatusPill tone={darts.length > 0 ? "good" : "warn"}>
            {darts.length === 0
              ? "No darts seen, tap to add"
              : darts.length < MAX_DARTS
              ? "One missing? Tap to add"
              : "Drag to correct"}
          </StatusPill>
        ) : (
          <StatusPill tone={advice.ok ? "good" : "busy"}>
            {!advice.ok
              ? advice.text
              : count > 0
              ? `${count} dart${count > 1 ? "s" : ""} seen`
              : "Hold still…"}
          </StatusPill>
        )}
        {photo ? (
          <button type="button" className={styles.smallButton} onClick={again}>
            <ArrowPathIcon className="w-4 h-4" aria-hidden="true" />
            Again
          </button>
        ) : (
          <button type="button" className={styles.smallButton} onClick={onSetup}>
            Other board
          </button>
        )}
      </StageBar>
    </div>
  );
}
