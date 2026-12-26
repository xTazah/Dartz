import React from "react";
import styles from "@/app/styles/camera.module.scss";
import type { CameraMode } from "../cameraStore";

const BOARD = { x: 160, y: 30 };
/** Point at an angle from the board's normal, seen from above. */
const from = (deg: number, r: number) => {
  const a = (deg * Math.PI) / 180;
  return { x: BOARD.x + r * Math.sin(a), y: BOARD.y + r * Math.cos(a) };
};
const wedge = (a: number, b: number, r: number) => {
  const p = from(a, r);
  const q = from(b, r);
  return `M${BOARD.x} ${BOARD.y}L${p.x} ${p.y}A${r} ${r} 0 0 0 ${q.x} ${q.y}Z`;
};

/** Seen from above: where the camera goes, and why not straight ahead. */
function MountedArt() {
  return (
    <svg viewBox="0 0 320 190" className={styles.art} role="img" aria-label="Seen from above: the camera stands 25 to 50 degrees to the side of the board, beside the line of throw.">
      <defs>
        <clipPath id="dz-art-room">
          <rect x="0" y="24" width="320" height="166" />
        </clipPath>
      </defs>
      <path d={wedge(25, 52, 118)} className={styles.artZone} />
      <path d={wedge(-52, -25, 118)} className={styles.artZone} />
      <line x1="20" y1="24" x2="300" y2="24" className={styles.artWall} />
      <rect x={BOARD.x - 34} y="24" width="68" height="7" rx="2" className={styles.artBoard} />
      <line x1={BOARD.x} y1="150" x2={BOARD.x} y2="40" className={styles.artThrow} />
      <circle cx={BOARD.x} cy="166" r="9" className={styles.artPlayer} />
      <text x={BOARD.x + 16} y="171" className={styles.artText}>You</text>
      <g clipPath="url(#dz-art-room)">
        <g className={styles.artCamera}>
          <path d={`M${BOARD.x} 138L${BOARD.x - 46} 0L${BOARD.x + 46} 0Z`} className={styles.artCone} />
          <rect x={BOARD.x - 11} y="134" width="22" height="15" rx="4" className={styles.artDevice} />
          <circle cx={BOARD.x} cy="141" r="4" className={styles.artLens} />
        </g>
      </g>
    </svg>
  );
}

/** A phone closes in on a board and locks on to it. */
function HandheldArt() {
  return (
    <svg viewBox="0 0 320 190" className={styles.art} role="img" aria-label="A phone is pointed at the board with three darts in it until the outline turns green.">
      <g transform="translate(160 95)">
        <circle r="44" className={styles.artBoard} />
        <circle r="34" className={styles.artRing} />
        <circle r="21" className={styles.artRing} />
        <circle r="4" className={styles.artBull} />
        {[[-12, -24], [6, -20], [13, 15]].map(([x, y]) => (
          <g key={x} transform={`translate(${x} ${y})`} className={styles.artDart}>
            <line x1="0" y1="0" x2="11" y2="-8" />
            <circle r="2" />
          </g>
        ))}
        <g className={styles.artPhone}>
          <rect x="-54" y="-86" width="108" height="172" rx="16" className={styles.artPhoneBody} />
          <circle r="44" className={styles.artLock} pathLength={1} />
        </g>
      </g>
    </svg>
  );
}

export default function PlacementArt({ mode }: { mode: CameraMode }) {
  return mode === "mounted" ? <MountedArt /> : <HandheldArt />;
}
