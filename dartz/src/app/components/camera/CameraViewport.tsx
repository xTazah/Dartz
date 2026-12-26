import React, { useMemo } from "react";
import { applyHomography } from "@/app/vision/homography";
import type { BoardPoint, Homography } from "@/app/vision/types";
import styles from "@/app/styles/camera.module.scss";
import type { CameraStream } from "./useCameraStream";
import BoardOutline from "./BoardOutline";

export interface Pin {
  position: BoardPoint;
  label: string;
}

interface CameraViewportProps {
  stream: CameraStream;
  homography?: Homography | null;
  detail?: "wires" | "ring";
  /** Outline colour: found and usable, or still searching. */
  locked?: boolean;
  /** Fill the view with the board instead of showing the whole picture. */
  zoom?: boolean;
  pins?: Pin[];
  /** Width / height of this element. */
  shape?: number;
  /** Placed on the picture, positioned in percent of the camera frame. */
  layer?: React.ReactNode;
  children?: React.ReactNode;
}

/** Space around the board when zoomed in, relative to its size. */
const ZOOM_MARGIN = 1.35;
const RIM = Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12).map((a) => ({ x: Math.cos(a), y: Math.sin(a) }));

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Size and offset of the picture inside the view, all in units of the view's width. */
function layout(aspect: number, shape: number, board: Homography | null) {
  const height = 1 / shape;
  if (!board) {
    const width = Math.min(1, aspect / shape);
    return { width, left: (1 - width) / 2, top: (height - width / aspect) / 2 };
  }
  const rim = RIM.map((p) => applyHomography(board, p));
  const xs = rim.map((p) => p.x);
  const ys = rim.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const cover = Math.max(1, aspect / shape);
  const width = clamp(Math.min(1 / (x1 - x0), height / (y1 - y0)) / ZOOM_MARGIN, cover, cover * 6);
  return {
    width,
    left: clamp(0.5 - ((x0 + x1) / 2) * width, 1 - width, 0),
    top: clamp(height / 2 - ((y0 + y1) / 2) * width, height - width / aspect, 0),
  };
}

const percent = (n: number) => `${(n * 100).toFixed(3)}%`;

/** The live picture with the detected board drawn on top. */
export default function CameraViewport({
  stream,
  homography = null,
  detail = "ring",
  locked = true,
  zoom = false,
  pins = [],
  shape = 1,
  layer,
  children,
}: CameraViewportProps) {
  const { aspect, videoProps, status } = stream;
  const box = useMemo(() => layout(aspect, shape, zoom ? homography : null), [aspect, shape, zoom, homography]);

  return (
    <div className={styles.viewport} style={{ aspectRatio: shape }}>
      <div
        className={styles.picture}
        style={{ width: percent(box.width), aspectRatio: aspect, left: percent(box.left), top: percent(box.top * shape) }}
      >
        <video {...videoProps} className={styles.video} data-live={status === "live"} autoPlay playsInline muted aria-hidden="true" />
        {homography && (
          <svg
            viewBox={`0 0 1 ${1 / aspect}`}
            className={`${styles.overlay} ${locked ? styles.overlayLocked : ""}`}
            aria-hidden="true"
          >
            <BoardOutline homography={homography} detail={detail} />
          </svg>
        )}
        {homography &&
          pins.map((pin, i) => {
            const { x, y } = applyHomography(homography, pin.position);
            return (
              <span key={i} className={styles.pin} style={{ left: percent(x), top: percent(y * aspect) }} aria-hidden="true">
                <span className={styles.pinLabel}>{pin.label}</span>
              </span>
            );
          })}
        {layer}
      </div>
      {children}
    </div>
  );
}
