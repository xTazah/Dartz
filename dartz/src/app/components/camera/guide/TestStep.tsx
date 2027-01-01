"use client";

import React, { useState } from "react";
import type { BoardView, Homography, VisionClient } from "@/app/vision/types";
import { dartFeedback } from "@/app/utils/feedback";
import { dartLabel } from "@/app/components/lobby/game/turn";
import styles from "@/app/styles/camera.module.scss";
import { boardAdvice } from "../advice";
import { CameraDart, fromDetection } from "../cameraDart";
import type { CameraSetup } from "../cameraStore";
import type { CameraStream } from "../useCameraStream";
import { useDartReader } from "../useDartReader";
import { useLiveTracker } from "../useLiveTracker";
import BoardPhoto from "../BoardPhoto";
import CameraErrorCard from "../CameraErrorCard";
import CameraViewport from "../CameraViewport";
import StatusPill from "../StatusPill";

interface TestStepProps {
  draft: CameraSetup;
  stream: CameraStream;
  vision: () => Promise<VisionClient>;
  onMoved: (homography: Homography, aspect: number) => void;
  onDone: () => void;
  onRealign: () => void;
}

interface Result {
  darts: CameraDart[];
  view: BoardView | null;
}

export default function TestStep({ draft, stream, vision, onMoved, onDone, onRealign }: TestStepProps) {
  const [result, setResult] = useState<Result | null>(null);
  const [wrong, setWrong] = useState(false);
  const mounted = draft.mode === "mounted";

  const show = (next: Result) => {
    setResult(next);
    setWrong(false);
    const last = next.darts[next.darts.length - 1];
    if (last) dartFeedback(last.hit.score, last.hit.multiplier);
  };

  const live = useLiveTracker({
    stream,
    vision,
    enabled: mounted,
    homography: draft.homography,
    aspect: draft.aspect,
    emptyBoard: draft.emptyBoard,
    onDart: (dart, view) => show({ darts: [fromDetection(dart)], view }),
    onCleared: () => {},
    onMoved,
  });
  const reader = useDartReader({
    stream,
    vision,
    enabled: !mounted && !result,
    emptyBoard: draft.emptyBoard,
    initial: draft.homography,
    autoAccept: 1,
    onAccept: show,
  });

  if (stream.error) return <CameraErrorCard error={stream.error} onRetry={stream.retry} />;

  const advice = boardAdvice(reader.detection);
  // A dart thrown while it is settling would be taken for part of the board.
  const watching = live.phase !== "searching" && live.phase !== "settling" && live.phase !== "lost";
  const status = mounted
    ? live.phase === "lost"
      ? "Can't see the board"
      : watching
      ? "Watching the board"
      : "Looking at the board…"
    : advice.ok
    ? "Hold still…"
    : advice.text;

  return (
    <div className={styles.split}>
      <CameraViewport
        stream={stream}
        homography={mounted ? live.homography : reader.detection?.homography}
        locked={mounted ? watching : advice.ok}
        zoom={mounted}
      >
        {result?.view && (
          <div className={styles.photoCover}>
            <BoardPhoto view={result.view} darts={result.darts} />
          </div>
        )}
        {!result && (
          <div className={styles.viewportStatus}>
            <StatusPill tone={(mounted ? watching : advice.ok) ? "good" : "busy"}>{status}</StatusPill>
          </div>
        )}
      </CameraViewport>

      <div className={styles.side}>
        {!result ? (
          <>
            <h2>{mounted ? "Throw a dart" : "Stick a dart in the board"}</h2>
            <p>
              {mounted
                ? "Any field will do. It should show up here a moment after it lands."
                : "Then point the phone at the board and hold it still for a moment."}
            </p>
            <div className={styles.actions}>
              <button type="button" className={styles.quietButton} onClick={onDone}>
                Skip the test
              </button>
            </div>
          </>
        ) : wrong ? (
          <>
            <h2>Let&apos;s fix that</h2>
            <ul className={styles.bullets}>
              <li>Move the camera more to the side, so it sees the points of the darts</li>
              <li>Get closer, the board should fill most of the picture</li>
              <li>Add light from the front, without a hard shadow</li>
            </ul>
            <div className={styles.actions}>
              <button type="button" className={styles.primaryButton} onClick={onRealign}>
                Move the camera
              </button>
              <button type="button" className={styles.quietButton} onClick={() => setResult(null)}>
                {mounted ? "Throw another" : "Read again"}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className={styles.resultCaption}>That was</p>
            <p className={styles.result}>
              {result.darts.map((d) => dartLabel(d.hit.score, d.hit.multiplier)).join(" · ") || "nothing"}
            </p>
            <div className={styles.actions}>
              <button type="button" className={styles.primaryButton} onClick={onDone}>
                Yes, that&apos;s right
              </button>
              <button type="button" className={styles.quietButton} onClick={() => setWrong(true)}>
                No
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
