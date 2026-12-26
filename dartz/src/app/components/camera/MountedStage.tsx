"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CheckIcon, PencilSquareIcon } from "@heroicons/react/24/outline";
import type { BoardView } from "@/app/vision/types";
import { playSound } from "@/app/utils/feedback";
import { usePreferences } from "@/app/utils/preferencesStore";
import { dartLabel, MAX_DARTS } from "@/app/components/lobby/game/turn";
import styles from "@/app/styles/camera.module.scss";
import { boardViewFromDataUrl } from "./boardImage";
import { fromDetection, placedAt } from "./cameraDart";
import { useCameraStore, type CameraSetup } from "./cameraStore";
import type { StageProps } from "./CameraStage";
import { useCameraStream } from "./useCameraStream";
import { LivePhase, useLiveTracker } from "./useLiveTracker";
import { useVision } from "./useVision";
import BoardPhoto from "./BoardPhoto";
import CameraErrorCard from "./CameraErrorCard";
import CameraViewport from "./CameraViewport";
import StageBar from "./StageBar";
import StatusPill, { StatusTone } from "./StatusPill";

const FLASH_MS = 1400;

const plural = (n: number) => `${n} dart${n > 1 ? "s" : ""}`;

function statusOf(phase: LivePhase, entered: number, inBoard: number, autoConfirm: boolean): [StatusTone, string] {
  if (phase === "searching" || phase === "settling") return ["busy", "Looking at the board…"];
  if (phase === "lost") return ["warn", "Can't see the board"];
  // Before "blocked", because pulling the darts puts a hand in front of the board.
  if (entered >= MAX_DARTS) return ["good", autoConfirm ? "Pull darts to confirm" : "Confirm your turn"];
  if (phase === "blocked") return ["warn", "Something is in front of the board"];
  if (entered === 0 && inBoard > 0) return ["warn", `Pull out the ${plural(inBoard)} from before`];
  return ["good", `Throw dart ${entered + 1}`];
}

/** A fixed camera that watches every dart land. */
export default function MountedStage({
  setup,
  darts,
  active,
  waiting,
  paused,
  onAddDart,
  onReplaceDart,
  onCleared,
  onSetup,
  onHelp,
}: StageProps & { setup: CameraSetup }) {
  const updateSetup = useCameraStore((s) => s.updateSetup);
  const autoConfirm = usePreferences((s) => s.cameraAutoConfirm);
  const [fixing, setFixing] = useState(false);
  const [photo, setPhoto] = useState<BoardView | null>(null);
  const [flash, setFlash] = useState<{ id: number; label: string } | null>(null);

  const vision = useVision();
  const stream = useCameraStream({ enabled: !paused, deviceId: setup.deviceId, deviceLabel: setup.deviceLabel });
  const { phase, homography, dartsInBoard } = useLiveTracker({
    stream,
    vision,
    enabled: !paused,
    homography: setup.homography,
    aspect: setup.aspect,
    emptyBoard: setup.emptyBoard,
    onDart: (dart, view) => {
      if (view) setPhoto(view);
      if (!active) return;
      if (waiting) return playSound("attention");
      if (darts.length >= MAX_DARTS) return;
      onAddDart(fromDetection(dart));
      setFlash({ id: Date.now(), label: dartLabel(dart.score, dart.multiplier) });
    },
    onCleared: () => active && onCleared(),
    onMoved: (h, aspect) => updateSetup({ homography: h, aspect }),
  });

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), FLASH_MS);
    return () => clearTimeout(t);
  }, [flash]);

  // Until the first dart there is no photo yet, so darts are placed on the empty board.
  useEffect(() => {
    let stale = false;
    void boardViewFromDataUrl(setup.emptyBoard).then((view) => !stale && setPhoto((p) => p ?? view));
    return () => {
      stale = true;
    };
  }, [setup.emptyBoard]);

  useEffect(() => {
    if (!active) setFixing(false);
  }, [active]);

  const pins = useMemo(
    () => darts.map((d) => ({ position: d.position, label: dartLabel(d.hit.score, d.hit.multiplier) })),
    [darts]
  );
  const [tone, text]: [StatusTone, string] = waiting
    ? ["warn", "Check your last turn first"]
    : statusOf(phase, darts.length, dartsInBoard, autoConfirm);

  if (stream.error) {
    return active ? <CameraErrorCard error={stream.error} onRetry={stream.retry} /> : null;
  }

  return (
    <div className={`${styles.stage} ${active ? "" : styles.stageCompact}`}>
      <CameraViewport stream={stream} homography={homography} zoom pins={active ? pins : []} locked={phase !== "lost"}>
        {fixing && (
          <div className={styles.photoCover}>
            <BoardPhoto
              view={photo}
              darts={darts}
              onMove={(i, p) => onReplaceDart(i, placedAt(p))}
              onAdd={darts.length < MAX_DARTS ? (p) => onAddDart(placedAt(p)) : undefined}
            />
          </div>
        )}
        {flash && !fixing && (
          <span key={flash.id} className={styles.flash} aria-hidden="true">
            {flash.label}
          </span>
        )}
      </CameraViewport>

      <StageBar onHelp={active ? onHelp : undefined}>
        {active ? (
          <StatusPill tone={fixing ? "good" : tone}>
            {fixing ? (darts.length < MAX_DARTS ? "Tap or drag darts" : "Drag darts to move") : text}
          </StatusPill>
        ) : (
          <StatusPill tone={phase === "lost" ? "warn" : "good"}>
            {phase === "lost" ? "Camera can't see the board" : "Camera is ready for your next turn"}
          </StatusPill>
        )}
        {active && phase === "lost" && !fixing && (
          <button type="button" className={styles.smallButton} onClick={onSetup}>
            Set up again
          </button>
        )}
        {active && (
          <button type="button" className={styles.smallButton} aria-pressed={fixing} onClick={() => setFixing((f) => !f)}>
            {fixing ? <CheckIcon className="w-4 h-4" aria-hidden="true" /> : <PencilSquareIcon className="w-4 h-4" aria-hidden="true" />}
            {fixing ? "Done" : "Fix"}
          </button>
        )}
      </StageBar>
    </div>
  );
}
