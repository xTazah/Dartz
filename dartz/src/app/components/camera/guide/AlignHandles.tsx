"use client";

import React, { useRef, useState } from "react";
import { applyHomography, HANDLE_POINTS, homographyFromPoints } from "@/app/vision/homography";
import type { Homography, ImagePoint } from "@/app/vision/types";
import styles from "@/app/styles/camera.module.scss";
import type { CameraStream } from "../useCameraStream";
import Loupe from "../Loupe";

const LABELS = ["20", "6", "3", "11"];

/** A board in the middle of the picture, to start from when nothing was found. */
export function defaultHomography(aspect: number): Homography {
  const r = 0.35 * Math.min(1, 1 / aspect);
  return [r, 0, 0.5, 0, -r, 0.5 / aspect, 0, 0, 1];
}

interface AlignHandlesProps {
  stream: CameraStream;
  homography: Homography;
  onChange: (homography: Homography) => void;
  /** The finger is off: time to fine-tune. */
  onRelease: (homography: Homography) => void;
}

/** Four handles on the outer wire at 20, 6, 3 and 11. Rendered as the layer of a CameraViewport. */
export default function AlignHandles({ stream, homography, onChange, onRelease }: AlignHandlesProps) {
  const root = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [still, setStill] = useState<HTMLCanvasElement | null>(null);
  const points = HANDLE_POINTS.map((p) => applyHomography(homography, p));

  const moved = (index: number, to: ImagePoint) =>
    homographyFromPoints(HANDLE_POINTS, points.map((p, i) => (i === index ? to : p)));

  const start = (e: React.PointerEvent, index: number) => {
    if (e.button !== 0) return;
    root.current!.setPointerCapture(e.pointerId);
    const frame = stream.grab();
    if (frame) {
      const canvas = document.createElement("canvas");
      canvas.width = frame.width;
      canvas.height = frame.height;
      canvas.getContext("2d")?.putImageData(frame as ImageData, 0, 0);
      setStill(canvas);
    }
    setDragging(index);
  };

  const drag = (e: React.PointerEvent) => {
    if (dragging === null) return;
    const box = root.current!.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    const y = Math.min(1, Math.max(0, (e.clientY - box.top) / box.height)) / stream.aspect;
    const next = moved(dragging, { x, y });
    if (next) onChange(next);
  };

  const finish = () => {
    if (dragging === null) return;
    setDragging(null);
    onRelease(homography);
  };

  const onKey = (e: React.KeyboardEvent, index: number) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = moved(index, { x: points[index].x + step[0] * 0.003, y: points[index].y + step[1] * 0.003 });
    if (next) onChange(next);
  };

  return (
    <div ref={root} className={styles.handles} onPointerMove={drag} onPointerUp={finish} onPointerCancel={finish}>
      {points.map((p, i) => (
        <button
          key={LABELS[i]}
          type="button"
          className={styles.handle}
          style={{ left: `${p.x * 100}%`, top: `${p.y * stream.aspect * 100}%` }}
          onPointerDown={(e) => start(e, i)}
          onKeyDown={(e) => onKey(e, i)}
          onKeyUp={(e) => e.key.startsWith("Arrow") && onRelease(homography)}
          aria-label={`Outer wire at the ${LABELS[i]}. Move it with the arrow keys.`}
        >
          {LABELS[i]}
        </button>
      ))}
      {dragging !== null && still && root.current && (
        <Loupe
          source={still}
          x={points[dragging].x}
          y={points[dragging].y * stream.aspect}
          span={0.12}
          label={LABELS[dragging]}
          container={root.current}
        />
      )}
    </div>
  );
}
