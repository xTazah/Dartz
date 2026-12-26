"use client";

import { useEffect, useRef, useState } from "react";
import type { BoardView, Homography, VisionClient } from "@/app/vision/types";
import { dartLabel, MAX_DARTS } from "@/app/components/lobby/game/turn";
import { boardViewFromDataUrl } from "./boardImage";
import { CameraDart, fromDetection } from "./cameraDart";
import { useBoardFinder } from "./useBoardFinder";
import type { CameraStream } from "./useCameraStream";

export interface Reading {
  darts: CameraDart[];
  view: BoardView;
}

interface Options {
  stream: CameraStream;
  vision: () => Promise<VisionClient>;
  enabled: boolean;
  /** Data URL of the empty board. */
  emptyBoard: string;
  initial?: Homography;
  /** With this many darts, seen twice in a row, the reading is taken without a tap. */
  autoAccept: number;
  onAccept: (reading: Reading) => void;
}

/** Reading takes longer than finding the board, so only every third steady round reads. */
const READ_EVERY = 3;

const signature = (darts: CameraDart[]) => darts.map((d) => dartLabel(d.hit.score, d.hit.multiplier)).sort().join(" ");

/** Reads the darts from a camera held in hand as soon as it is held still. */
export function useDartReader({ stream, vision, enabled, emptyBoard, initial, autoAccept, onAccept }: Options) {
  const [reading, setReading] = useState<Reading | null>(null);
  const [requested, setRequested] = useState(false);
  const empty = useRef<Promise<BoardView> | null>(null);

  useEffect(() => {
    empty.current = boardViewFromDataUrl(emptyBoard);
  }, [emptyBoard]);

  useEffect(() => {
    if (enabled) return;
    setReading(null);
    setRequested(false);
  }, [enabled]);

  const { detection } = useBoardFinder({
    stream,
    vision,
    enabled,
    initial,
    onSteady: async (found, steadyFor, client, isCurrent) => {
      if (!requested && steadyFor % READ_EVERY !== 0) return;
      const frame = stream.grab();
      if (!frame || !empty.current) return;
      // The hand has moved on since the last frame, so this one is aligned again.
      const picture = { data: frame.data.slice(), width: frame.width, height: frame.height };
      const { homography } = await client.refineBoard(frame, found.homography);
      const { darts, view } = await client.readDarts(picture, homography, await empty.current);
      if (!isCurrent()) return;
      const next: Reading = { darts: darts.slice(0, MAX_DARTS).map(fromDetection), view };
      const confirmed =
        next.darts.length >= autoAccept && !!reading && signature(reading.darts) === signature(next.darts);
      if (requested || confirmed) onAccept(next);
      else setReading(next);
    },
  });

  return { detection, reading, requested, request: () => setRequested(true) };
}
