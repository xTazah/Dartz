"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

// Per-device user preferences, persisted in localStorage.
// Account-level settings (dart colour, allow-no-auth) live on the server instead.

export type ThemePreference = "light" | "dark" | "system";
export type InputModePreference = "dartboard" | "manual" | "camera";
export type MatchFormatType = "single" | "legs" | "sets";
export type OutMode = "double" | "straight" | "master";
export type X01Start = 301 | 501 | 701;

export interface Preferences {
  theme: ThemePreference;
  /** Input mode the game screen opens with. */
  inputMode: InputModePreference;
  /** Offers the camera as input. Its alignment is stored separately, see cameraStore. */
  cameraEnabled: boolean;
  /** Mounted camera: pulling the darts out confirms the turn. */
  cameraAutoConfirm: boolean;
  /** The hint about camera scoring in the game was closed. */
  cameraHintDismissed: boolean;
  /** Short sound effects (dart hit, bust, leg won). */
  soundEnabled: boolean;
  /** Spoken score caller ("one hundred and eighty"). */
  callerEnabled: boolean;
  /** Vibration feedback on devices that support it. */
  hapticsEnabled: boolean;
  showCheckoutHints: boolean;
  /** Emote button and emote bubbles in lobbies. */
  showEmotes: boolean;
  /** Pop-ups for chat messages while the chat is closed. */
  chatNotifications: boolean;
  /** Defaults applied when the user creates a new lobby. */
  defaultMatchFormat: MatchFormatType;
  defaultLegs: number;
  defaultSets: number;
  defaultOutMode: OutMode;
  defaultX01Start: X01Start;
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: "system",
  inputMode: "dartboard",
  cameraEnabled: false,
  cameraAutoConfirm: true,
  cameraHintDismissed: false,
  soundEnabled: true,
  callerEnabled: false,
  hapticsEnabled: true,
  showCheckoutHints: true,
  showEmotes: true,
  chatNotifications: true,
  defaultMatchFormat: "single",
  defaultLegs: 3,
  defaultSets: 1,
  defaultOutMode: "double",
  defaultX01Start: 501,
};

interface PreferencesState extends Preferences {
  setPreference: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  resetPreferences: () => void;
}

export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      ...DEFAULT_PREFERENCES,
      setPreference: (key, value) => set({ [key]: value } as Partial<PreferencesState>),
      resetPreferences: () => set({ ...DEFAULT_PREFERENCES }),
    }),
    { name: "dartz-preferences", version: 1 }
  )
);

/** Non-reactive read for code outside React (sound helpers, event handlers). */
export const getPreferences = (): Preferences => usePreferences.getState();
