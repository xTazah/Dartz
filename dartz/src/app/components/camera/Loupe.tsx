import React, { useEffect, useRef } from "react";
import styles from "@/app/styles/camera.module.scss";

interface LoupeProps {
  source: HTMLCanvasElement;
  /** Point under the finger, 0..1 of the source on both axes. */
  x: number;
  y: number;
  /** Share of the source's width that is shown. */
  span: number;
  label?: string;
  /** The element it is placed in, which is as large as the picture. */
  container: HTMLElement;
}

const SIZE = 128;
/** From the finger to the middle of the loupe. */
const DISTANCE = 104;
const EDGE = SIZE / 2 + 4;

const clamp = (n: number, size: number) => Math.min(size - EDGE, Math.max(EDGE, n));

/** Above the finger if there is room, else below it, else beside it. */
function place(x: number, y: number, width: number, height: number) {
  if (y - DISTANCE >= EDGE) return { left: clamp(x, width), top: y - DISTANCE };
  // The label hangs over the lower edge.
  if (y + DISTANCE <= height - EDGE - 12) return { left: clamp(x, width), top: y + DISTANCE };
  return { left: x > width / 2 ? x - DISTANCE : x + DISTANCE, top: clamp(y, height) };
}

/** Shows what the finger covers. */
export default function Loupe({ source, x, y, span, label, container }: LoupeProps) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    const side = span * source.width;
    context.clearRect(0, 0, SIZE, SIZE);
    context.drawImage(source, x * source.width - side / 2, y * source.height - side / 2, side, side, 0, 0, SIZE, SIZE);
  }, [source, x, y, span]);

  const { clientWidth, clientHeight } = container;
  return (
    <div className={styles.loupe} style={place(x * clientWidth, y * clientHeight, clientWidth, clientHeight)} aria-hidden="true">
      <canvas ref={canvas} width={SIZE} height={SIZE} />
      {label && <span className={styles.loupeLabel}>{label}</span>}
    </div>
  );
}
