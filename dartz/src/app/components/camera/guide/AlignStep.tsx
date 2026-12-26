"use client";

import React, { useEffect, useState } from "react";
import { CheckCircleIcon, ExclamationTriangleIcon } from "@heroicons/react/24/solid";
import { BOARD_LOCK_CONFIDENCE } from "@/app/vision/board";
import type { Frame, Homography, VisionClient } from "@/app/vision/types";
import styles from "@/app/styles/camera.module.scss";
import { boardAdvice, positionChecks } from "../advice";
import { useBoardFinder } from "../useBoardFinder";
import type { CameraStream } from "../useCameraStream";
import CameraErrorCard from "../CameraErrorCard";
import CameraViewport from "../CameraViewport";
import StatusPill from "../StatusPill";
import AlignHandles, { defaultHomography } from "./AlignHandles";

/** Rounds the board has to be held still before it is taken, about one second. */
const STEADY_ROUNDS = 8;
/** When to point out the manual way. */
const OFFER_HELP_MS = 8000;

export interface Alignment {
  frame: Frame;
  homography: Homography;
}

interface AlignStepProps {
  stream: CameraStream;
  vision: () => Promise<VisionClient>;
  onPickDevice: (id: string) => void;
  onAligned: (alignment: Alignment) => void;
}

export default function AlignStep({ stream, vision, onPickDevice, onAligned }: AlignStepProps) {
  const [manual, setManual] = useState<{ homography: Homography; fits: boolean | null } | null>(null);
  const [progress, setProgress] = useState(0);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (stream.status !== "live") return;
    const t = setTimeout(() => setSlow(true), OFFER_HELP_MS);
    return () => clearTimeout(t);
  }, [stream.status]);

  const take = async (homography: Homography) => {
    const frame = stream.grab();
    if (!frame) return;
    const copy: Frame = { data: frame.data.slice(), width: frame.width, height: frame.height };
    const refined = await (await vision()).refineBoard(frame, homography);
    onAligned({ frame: copy, homography: refined.homography });
  };

  const { detection } = useBoardFinder({
    stream,
    vision,
    enabled: !manual,
    onSteady: async (found, steadyFor) => {
      setProgress(Math.min(1, steadyFor / STEADY_ROUNDS));
      // With a warning on screen the player decides, see "Use it anyway".
      const perfect = positionChecks(found).every((c) => c.state === "good");
      if (steadyFor >= STEADY_ROUNDS && perfect) await take(found.homography);
    },
  });

  const advice = boardAdvice(detection);
  useEffect(() => {
    if (!advice.ok) setProgress(0);
  }, [advice.ok]);

  if (stream.error) return <CameraErrorCard error={stream.error} onRetry={stream.retry} />;

  const checks = positionChecks(detection);
  const warned = advice.ok && checks.some((c) => c.state === "warn");

  const release = async (homography: Homography) => {
    const frame = stream.grab();
    if (!frame) return;
    const refined = await (await vision()).refineBoard(frame, homography);
    const fits = refined.confidence >= BOARD_LOCK_CONFIDENCE;
    setManual((m) => m && { homography: fits ? refined.homography : homography, fits });
  };

  return (
    <div className={styles.split}>
      <CameraViewport
        stream={stream}
        shape={Math.min(16 / 9, Math.max(0.8, stream.aspect))}
        homography={manual ? manual.homography : detection?.homography}
        detail={manual ? "wires" : "ring"}
        locked={manual ? !!manual.fits : advice.ok}
        layer={
          manual && (
            <AlignHandles
              stream={stream}
              homography={manual.homography}
              onChange={(homography) => setManual({ homography, fits: null })}
              onRelease={release}
            />
          )
        }
      >
        {!manual && (
          <div className={styles.viewportStatus}>
            <StatusPill tone={advice.ok ? (warned ? "warn" : "good") : "busy"}>
              {stream.status === "live" ? advice.text : "Starting the camera…"}
            </StatusPill>
          </div>
        )}
        {progress > 0 && !manual && !warned && (
          <div className={styles.holdBar} aria-hidden="true">
            <span style={{ transform: `scaleX(${progress})` }} />
          </div>
        )}
      </CameraViewport>

      <div className={styles.side}>
        <h2>{manual ? "Drag the four points" : "Aim at the empty board"}</h2>
        <p>
          {manual
            ? "Put each point on the outermost wire, in the middle of its number. It snaps into place when it's close."
            : "Take all darts out and get the whole board into the picture. It is recognised by itself."}
        </p>

        {!manual && (
          <ul className={styles.checks}>
            {checks.map(({ label, state }) => (
              <li key={label} data-state={state}>
                {state === "good" && <CheckCircleIcon className="w-5 h-5" aria-hidden="true" />}
                {state === "warn" && <ExclamationTriangleIcon className="w-5 h-5" aria-hidden="true" />}
                {state === "open" && <span className={styles.openCheck} aria-hidden="true" />}
                {label}
                <span className={styles.sr}>{state === "good" ? "good" : state === "warn" ? "could be better" : "not yet"}</span>
              </li>
            ))}
          </ul>
        )}

        {stream.devices.length > 1 && (
          <label className={styles.devicePicker}>
            Camera
            <select className="dz-input" value={stream.activeDevice?.id ?? ""} onChange={(e) => onPickDevice(e.target.value)}>
              {stream.devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
        )}

        {manual?.fits === false && <p className={styles.warnText}>The lines don&apos;t match the wires yet.</p>}
        <div className={styles.actions}>
          {manual ? (
            <>
              <button type="button" className={styles.primaryButton} disabled={!manual.fits} onClick={() => take(manual.homography)}>
                Use this
              </button>
              <button type="button" className={styles.quietButton} onClick={() => setManual(null)}>
                Find it for me
              </button>
            </>
          ) : (
            <>
              {warned && detection && (
                <button type="button" className={styles.primaryButton} onClick={() => take(detection.homography)}>
                  Use it anyway
                </button>
              )}
              <button
                type="button"
                className={slow && !advice.ok ? styles.primaryButton : styles.quietButton}
                disabled={stream.status !== "live"}
                onClick={() => setManual({ homography: detection?.homography ?? defaultHomography(stream.aspect), fits: null })}
              >
                Align by hand
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
