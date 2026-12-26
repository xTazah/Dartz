"use client";

import React, { useEffect, useState } from "react";
import { ArrowUturnLeftIcon, ArrowUturnRightIcon } from "@heroicons/react/24/outline";
import { rotateSegments } from "@/app/vision/homography";
import type { BoardView, VisionClient } from "@/app/vision/types";
import styles from "@/app/styles/camera.module.scss";
import BoardPhoto from "../BoardPhoto";
import type { Alignment } from "./AlignStep";

interface CheckStepProps {
  alignment: Alignment;
  vision: () => Promise<VisionClient>;
  onChange: (alignment: Alignment) => void;
  onConfirm: (emptyBoard: BoardView) => void;
  onRetake: () => void;
}

/** The straightened picture makes a wrong alignment obvious at a glance. */
export default function CheckStep({ alignment, vision, onChange, onConfirm, onRetake }: CheckStepProps) {
  const [view, setView] = useState<BoardView | null>(null);

  useEffect(() => {
    let stale = false;
    const { frame, homography } = alignment;
    void vision()
      .then((client) => client.rectify({ data: frame.data.slice(), width: frame.width, height: frame.height }, homography))
      .then((rectified) => !stale && setView(rectified));
    return () => {
      stale = true;
    };
  }, [alignment, vision]);

  const turn = (segments: number) => onChange({ ...alignment, homography: rotateSegments(alignment.homography, segments) });

  return (
    <div className={styles.split}>
      <BoardPhoto view={view} darts={[]} wires />
      <div className={styles.side}>
        <h2>Does this look right?</h2>
        <ul className={styles.bullets}>
          <li>The green lines sit on the wires</li>
          <li>The 20 is at the top, in the marked field</li>
          <li>There are no darts in the board</li>
        </ul>
        <div className={styles.turnRow} role="group" aria-label="Turn the board if the 20 is not at the top">
          <span>20 not at the top?</span>
          <button type="button" className={styles.smallButton} onClick={() => turn(1)} aria-label="Turn left by one number">
            <ArrowUturnLeftIcon className="w-4 h-4" aria-hidden="true" />
          </button>
          <button type="button" className={styles.smallButton} onClick={() => turn(-1)} aria-label="Turn right by one number">
            <ArrowUturnRightIcon className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.primaryButton} disabled={!view} onClick={() => view && onConfirm(view)}>
            Looks right
          </button>
          <button type="button" className={styles.quietButton} onClick={onRetake}>
            Try again
          </button>
        </div>
      </div>
    </div>
  );
}
