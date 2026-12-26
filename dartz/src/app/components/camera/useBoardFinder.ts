"use client";

import { useEffect, useRef, useState } from "react";
import { applyHomography } from "@/app/vision/homography";
import type { BoardDetection, Frame, Homography, VisionClient } from "@/app/vision/types";
import { boardAdvice } from "./advice";
import type { CameraStream } from "./useCameraStream";
import { useLoop } from "./useLoop";

const FIND_INTERVAL_MS = 120;
/** Movement of the board between two rounds that still counts as held still, relative to the frame width. */
const STEADY_SHIFT = 0.012;
/** One bad frame does not make the outline flicker. */
const FORGIVEN_MISSES = 3;

interface Options {
  stream: CameraStream;
  vision: () => Promise<VisionClient>;
  enabled: boolean;
  initial?: Homography;
  /** Every round with a usable board; `steadyFor` counts the rounds it has been held still. */
  onSteady?: (detection: BoardDetection, steadyFor: number, client: VisionClient, isCurrent: () => boolean) => Promise<void> | void;
}

const shift = (a: Homography, b: Homography) =>
  Math.max(
    ...[{ x: 0, y: 1 }, { x: 1, y: -1 }, { x: -1, y: -1 }].map((p) => {
      const from = applyHomography(a, p);
      const to = applyHomography(b, p);
      return Math.hypot(from.x - to.x, from.y - to.y);
    })
  );

/** Follows the board in the picture of a camera that is still being moved. */
export function useBoardFinder({ stream, vision, enabled, initial, onSteady }: Options) {
  const [detection, setDetection] = useState<BoardDetection | null>(null);
  const previous = useRef<Homography | undefined>(initial);
  const steady = useRef(0);
  const misses = useRef(0);
  const latest = useRef(onSteady);
  latest.current = onSteady;

  const running = enabled && stream.status === "live";
  useEffect(() => {
    if (running) return;
    setDetection(null);
    steady.current = 0;
  }, [running]);

  useLoop(running, FIND_INTERVAL_MS, async (isCurrent) => {
    const client = await vision();
    const frame: Frame | null = stream.grab();
    if (!frame) return;
    const found = await client.detectBoard(frame, previous.current);
    if (!isCurrent()) return;

    if (!found) {
      steady.current = 0;
      misses.current += 1;
      if (misses.current > FORGIVEN_MISSES) {
        setDetection(null);
        previous.current = undefined;
      }
      return;
    }
    misses.current = 0;
    const still = previous.current && shift(previous.current, found.homography) < STEADY_SHIFT;
    previous.current = found.homography;
    setDetection(found);
    steady.current = still && boardAdvice(found).ok ? steady.current + 1 : 0;
    if (steady.current > 0) await latest.current?.(found, steady.current, client, isCurrent);
  });

  return { detection };
}
