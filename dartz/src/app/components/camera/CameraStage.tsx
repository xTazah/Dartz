"use client";

import React, { useEffect, useRef } from "react";
import { dartLabel, dartSpokenLabel } from "@/app/components/lobby/game/turn";
import styles from "@/app/styles/camera.module.scss";
import { CameraDart, correctedTo, isDoubtful } from "./cameraDart";
import { useCameraStore } from "./cameraStore";
import HandheldStage from "./HandheldStage";
import MountedStage from "./MountedStage";

export interface StageProps {
  darts: CameraDart[];
  /** It is this device's turn. A mounted camera keeps watching in between. */
  active: boolean;
  /** The last turn is still waiting for an answer, so new darts do not count yet. */
  waiting: boolean;
  /** Camera off, e.g. while the guide needs it. */
  paused: boolean;
  /** Changes with every turn. */
  turnKey: string;
  onAddDart: (dart: CameraDart) => void;
  onReplaceDart: (index: number, dart: CameraDart) => void;
  onSetDarts: (darts: CameraDart[]) => void;
  /** All darts were pulled out of the board. */
  onCleared: () => void;
  /** Aligns the camera again, or for another board. */
  onSetup: () => void;
  onHelp: () => void;
}

/** Camera input for a turn. Needs a finished setup. */
export default function CameraStage(props: StageProps) {
  const setup = useCameraStore((s) => s.setup);
  const { darts, active, turnKey, onReplaceDart } = props;
  const root = useRef<HTMLDivElement>(null);

  // Below a tall scoreboard, e.g. on a phone: bring the camera and the confirm button into view.
  useEffect(() => {
    const box = root.current?.getBoundingClientRect();
    if (!active || !box || (box.top >= 0 && box.bottom <= window.innerHeight)) return;
    root.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [active, turnKey]);

  if (!setup) return null;
  const doubtful = darts.map((dart, index) => ({ dart, index })).filter(({ dart }) => isDoubtful(dart));

  return (
    <div ref={root} className={`${styles.camera} ${active ? "" : styles.cameraCompact}`}>
      {setup.mode === "mounted" ? <MountedStage setup={setup} {...props} /> : <HandheldStage setup={setup} {...props} />}

      {active &&
        doubtful.map(({ dart, index }) => (
          <div key={index} className={styles.doubt} role="group" aria-label={`Dart ${index + 1} was close to a wire`}>
            <span>
              Close call: <strong>{dartLabel(dart.hit.score, dart.hit.multiplier)}</strong>, or
            </span>
            {dart.alternatives.slice(0, 2).map((hit) => (
              <button
                key={dartLabel(hit.score, hit.multiplier)}
                type="button"
                className={styles.smallButton}
                onClick={() => onReplaceDart(index, correctedTo(hit, dart.position))}
                aria-label={`Change dart ${index + 1} to ${dartSpokenLabel(hit.score, hit.multiplier)}`}
              >
                {dartLabel(hit.score, hit.multiplier)}
              </button>
            ))}
          </div>
        ))}
    </div>
  );
}
