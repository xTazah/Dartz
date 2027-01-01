"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Homography } from "@/app/vision/types";

/** mounted: fixed camera that watches every dart. handheld: phone that takes a picture of each turn. */
export type CameraMode = "mounted" | "handheld";

export interface CameraSetup {
  mode: CameraMode;
  deviceId?: string;
  /** Some browsers hand out new device ids every session; the label then finds the camera again. */
  deviceLabel?: string;
  /** Where the board is in the picture. The starting point for the handheld mode only. */
  homography: Homography;
  /** Width / height of the frames the homography belongs to. */
  aspect: number;
  /** The empty board seen from the front, as a data URL. */
  emptyBoard: string;
}

interface CameraState {
  setup: CameraSetup | null;
  /**
   * For joining a lobby as its camera. Kept apart, because the same phone may also
   * read darts from the hand when it is played on.
   */
  standSetup: CameraSetup | null;
  setSetup: (setup: CameraSetup | null) => void;
  updateSetup: (patch: Partial<CameraSetup>) => void;
  setStandSetup: (setup: CameraSetup) => void;
}

/** Kept per device and apart from the preferences, so that resetting those does not lose the alignment. */
export const useCameraStore = create<CameraState>()(
  persist(
    (set) => ({
      setup: null,
      standSetup: null,
      setSetup: (setup) => set({ setup }),
      updateSetup: (patch) => set((s) => (s.setup ? { setup: { ...s.setup, ...patch } } : s)),
      setStandSetup: (standSetup) => set({ standSetup }),
    }),
    { name: "dartz-camera", version: 1 }
  )
);

export const isCameraSupported = (): boolean =>
  typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
