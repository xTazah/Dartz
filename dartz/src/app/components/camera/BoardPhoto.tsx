"use client";

import React, { useEffect, useRef, useState } from "react";
import { hitAt, VIEW_EXTENT } from "@/app/vision/board";
import type { BoardPoint, BoardView } from "@/app/vision/types";
import { dartLabel, dartSpokenLabel } from "@/app/components/lobby/game/turn";
import styles from "@/app/styles/camera.module.scss";
import { drawBoardView } from "./boardImage";
import type { CameraDart } from "./cameraDart";
import BoardOutline from "./BoardOutline";
import Loupe from "./Loupe";

interface BoardPhotoProps {
  view: BoardView | null;
  darts: Pick<CameraDart, "hit" | "position">[];
  /** Draws the wires on the photo, to check the alignment. */
  wires?: boolean;
  onMove?: (index: number, position: BoardPoint) => void;
  /** Absent when no further dart fits into the turn. */
  onAdd?: (position: BoardPoint) => void;
}

interface Drag {
  /** Dart being moved; null while a new one is placed. */
  index: number | null;
  position: BoardPoint;
}

const KEY_STEP = 0.01;
const toShare = (p: BoardPoint) => ({ x: (p.x / VIEW_EXTENT + 1) / 2, y: (1 - p.y / VIEW_EXTENT) / 2 });
const limit = (n: number) => Math.min(VIEW_EXTENT * 0.98, Math.max(-VIEW_EXTENT * 0.98, n));

/** The board from the front, with darts that can be dragged and placed by tapping. */
export default function BoardPhoto({ view, darts, wires = false, onMove, onAdd }: BoardPhotoProps) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);

  useEffect(() => {
    if (canvas.current && view) drawBoardView(canvas.current, view);
  }, [view]);

  const pointAt = (e: React.PointerEvent): BoardPoint => {
    const box = root.current!.getBoundingClientRect();
    return {
      x: limit(((e.clientX - box.left) / box.width) * 2 * VIEW_EXTENT - VIEW_EXTENT),
      y: limit(VIEW_EXTENT - ((e.clientY - box.top) / box.height) * 2 * VIEW_EXTENT),
    };
  };

  const start = (e: React.PointerEvent, index: number | null) => {
    if (e.button !== 0 || (index === null ? !onAdd : !onMove)) return;
    e.stopPropagation();
    root.current!.setPointerCapture(e.pointerId);
    // A dart only moves once the finger does, so that touching it changes nothing.
    setDrag({ index, position: index === null ? pointAt(e) : darts[index].position });
  };

  const finish = () => {
    if (!drag) return;
    setDrag(null);
    if (drag.index === null) onAdd?.(drag.position);
    else if (drag.position !== darts[drag.index]?.position) onMove?.(drag.index, drag.position);
  };

  const onPinKey = (e: React.KeyboardEvent, index: number) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!step || !onMove) return;
    e.preventDefault();
    const { x, y } = darts[index].position;
    onMove(index, { x: limit(x + step[0] * KEY_STEP), y: limit(y + step[1] * KEY_STEP) });
  };

  const shown = darts.map((d, i) =>
    drag?.index === i ? { position: drag.position, hit: hitAt(drag.position) } : d
  );
  if (drag?.index === null) shown.push({ position: drag.position, hit: hitAt(drag.position) });
  const dragged = drag && toShare(drag.position);

  return (
    <div
      ref={root}
      className={`${styles.photo} ${onAdd ? styles.photoAddable : ""} ${onAdd || onMove ? styles.photoEditable : ""}`}
      onPointerDown={(e) => start(e, null)}
      onPointerMove={(e) => drag && setDrag({ ...drag, position: pointAt(e) })}
      onPointerUp={finish}
      onPointerCancel={() => setDrag(null)}
    >
      <canvas ref={canvas} width={view?.size ?? 1} height={view?.size ?? 1} className={styles.photoCanvas} />
      {wires && (
        <svg
          viewBox={`${-VIEW_EXTENT} ${-VIEW_EXTENT} ${2 * VIEW_EXTENT} ${2 * VIEW_EXTENT}`}
          className={`${styles.overlay} ${styles.overlayLocked}`}
          aria-hidden="true"
        >
          <BoardOutline />
        </svg>
      )}
      {shown.map(({ position, hit }, i) => {
        const { x, y } = toShare(position);
        const active = drag && (drag.index === i || (drag.index === null && i === darts.length));
        return (
          <button
            key={i}
            type="button"
            className={`${styles.pin} ${styles.pinButton} ${active ? styles.pinActive : ""}`}
            style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
            disabled={!onMove}
            onPointerDown={(e) => start(e, i)}
            onKeyDown={(e) => onPinKey(e, i)}
            aria-label={`Dart ${i + 1}: ${dartSpokenLabel(hit.score, hit.multiplier)}. Move it with the arrow keys.`}
          >
            <span className={styles.pinLabel}>{dartLabel(hit.score, hit.multiplier)}</span>
          </button>
        );
      })}
      {drag && dragged && canvas.current && root.current && (
        <Loupe
          source={canvas.current}
          x={dragged.x}
          y={dragged.y}
          span={0.16}
          container={root.current}
          label={dartLabel(hitAt(drag.position).score, hitAt(drag.position).multiplier)}
        />
      )}
    </div>
  );
}
