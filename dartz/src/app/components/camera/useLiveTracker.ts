"use client";

import { useEffect, useRef, useState } from "react";
import { BOARD_LOCK_CONFIDENCE } from "@/app/vision/board";
import type { BoardDetection, BoardView, DetectedDart, Homography, TrackerPhase, VisionClient } from "@/app/vision/types";
import { boardViewFromDataUrl } from "./boardImage";
import type { CameraStream } from "./useCameraStream";
import { useLoop } from "./useLoop";

const TRACK_INTERVAL_MS = 90;
const LOCATE_INTERVAL_MS = 700;
/** Failed searches before the player is told; someone may just be walking past. */
const PATIENCE = 4;

export type LivePhase = TrackerPhase | "searching";

interface Options {
  stream: CameraStream;
  vision: () => Promise<VisionClient>;
  enabled: boolean;
  /** Where the board was last time. */
  homography: Homography;
  aspect: number;
  /** Data URL of the empty board. */
  emptyBoard: string;
  onDart: (dart: DetectedDart, view: BoardView | null) => void;
  onCleared: () => void;
  /** The board has been found in a new place. */
  onMoved: (homography: Homography, aspect: number) => void;
}

const usable = (d: BoardDetection | null): d is BoardDetection => !!d && d.confidence >= BOARD_LOCK_CONFIDENCE;

/** Watches a mounted camera: finds the board where it was (or wherever it is now) and reports darts. */
export function useLiveTracker(options: Options) {
  const { stream, vision, enabled } = options;
  const [phase, setPhase] = useState<LivePhase>("searching");
  const [homography, setHomography] = useState<Homography | null>(null);
  const [dartsInBoard, setDartsInBoard] = useState(0);
  const failures = useRef(0);
  const latest = useRef(options);
  latest.current = options;

  const running = enabled && stream.status === "live";
  // Another camera or a turned phone means a new picture: start over.
  const session = running ? `${stream.activeDevice?.id}:${stream.aspect.toFixed(2)}` : null;
  const [tracking, setTracking] = useState<string | null>(null);
  const isTracking = session !== null && tracking === session;

  useEffect(() => {
    setPhase("searching");
    setHomography(null);
    setDartsInBoard(0);
    failures.current = 0;
  }, [session]);

  useLoop(running && !isTracking, LOCATE_INTERVAL_MS, async (isCurrent) => {
    const { homography: saved, aspect, emptyBoard, onMoved } = latest.current;
    const client = await vision();
    const sameShape = Math.abs(aspect - stream.aspect) < 0.02;

    let frame = stream.grab();
    if (!frame) return;
    let found = sameShape ? await client.refineBoard(frame, saved) : null;
    if (!usable(found)) {
      frame = stream.grab();
      if (!frame) return;
      found = await client.detectBoard(frame, sameShape ? saved : undefined);
    }
    if (!isCurrent()) return;
    if (!usable(found)) {
      failures.current += 1;
      if (failures.current >= PATIENCE) setPhase("lost");
      return;
    }

    await client.startTracking(found.homography, await boardViewFromDataUrl(emptyBoard));
    if (!isCurrent()) return;
    setHomography(found.homography);
    onMoved(found.homography, stream.aspect);
    setPhase("settling");
    setTracking(session);
  });

  useLoop(isTracking, TRACK_INTERVAL_MS, async (isCurrent) => {
    const frame = stream.grab();
    if (!frame) return;
    const update = await (await vision()).track(frame, performance.now());
    if (!isCurrent()) return;
    setPhase(update.phase);
    setDartsInBoard(update.dartsInBoard);
    for (const event of update.events) {
      if (event.type === "dart") latest.current.onDart(event.dart, update.view ?? null);
      else if (event.type === "cleared") latest.current.onCleared();
      else {
        setHomography(event.homography);
        latest.current.onMoved(event.homography, stream.aspect);
      }
    }
  });

  // The next start looks for the board again: it may have moved meanwhile.
  useEffect(() => {
    if (!running) setTracking(null);
  }, [running]);

  return { phase, homography, dartsInBoard };
}
