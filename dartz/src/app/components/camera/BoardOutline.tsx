import React, { useMemo } from "react";
import { RING } from "@/app/vision/board";
import { applyHomography } from "@/app/vision/homography";
import type { BoardPoint, Homography } from "@/app/vision/types";
import styles from "@/app/styles/camera.module.scss";

type Project = (p: BoardPoint) => { x: number; y: number };

const polar = (r: number, angle: number): BoardPoint => ({ x: r * Math.sin(angle), y: r * Math.cos(angle) });

function path(points: BoardPoint[], project: Project, close = false): string {
  const at = points.map((p) => {
    const { x, y } = project(p);
    return `${x.toFixed(4)} ${y.toFixed(4)}`;
  });
  return `M${at.join("L")}${close ? "Z" : ""}`;
}

const CIRCLE = Array.from({ length: 72 }, (_, i) => (i * Math.PI) / 36);
const ring = (r: number, project: Project) => path(CIRCLE.map((a) => polar(r, a)), project, true);

const INNER_RINGS = [RING.innerBull, RING.outerBull, RING.trebleInner, RING.trebleOuter, RING.doubleInner];
const WIRES = Array.from({ length: 20 }, (_, i) => ((i + 0.5) * Math.PI) / 10);
const SECTOR_20 = [-1, -0.5, 0, 0.5, 1].map((t) => (t * Math.PI) / 20);

interface BoardOutlineProps {
  /** Where to draw the board; straight from the front without it. */
  homography?: Homography;
  /** "wires" draws every wire, "ring" only the outer edge and the 20. */
  detail?: "wires" | "ring";
}

/** The board's wires as SVG shapes in image coordinates. Goes inside an <svg>. */
export default function BoardOutline({ homography, detail = "wires" }: BoardOutlineProps) {
  const paths = useMemo(() => {
    const project: Project = homography ? (p) => applyHomography(homography, p) : ({ x, y }) => ({ x, y: -y });
    return {
      outer: ring(RING.doubleOuter, project),
      inner: INNER_RINGS.map((r) => ring(r, project)).join(""),
      wires: WIRES.map((a) => path([polar(RING.outerBull, a), polar(RING.doubleOuter, a)], project)).join(""),
      twenty: path(
        [...SECTOR_20.map((a) => polar(RING.doubleOuter, a)), ...[...SECTOR_20].reverse().map((a) => polar(RING.doubleInner, a))],
        project,
        true
      ),
    };
  }, [homography]);

  return (
    <g className={styles.outline}>
      {detail === "wires" && <path d={paths.inner + paths.wires} className={styles.outlineWires} />}
      <path d={paths.twenty} className={styles.outlineTwenty} />
      <path d={paths.outer} className={styles.outlineOuter} pathLength={1} />
    </g>
  );
}
