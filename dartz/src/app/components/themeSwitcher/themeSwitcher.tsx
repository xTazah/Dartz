"use client";

import React from "react";
import {
  SunIcon,
  MoonIcon,
  ComputerDesktopIcon,
} from "@heroicons/react/24/solid";
import { usePreferences, ThemePreference } from "@/app/utils/preferencesStore";

const ORDER: ThemePreference[] = ["system", "light", "dark"];
const LABEL: Record<ThemePreference, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

/**
 * Quick theme toggle: cycles System -> Light -> Dark. The full control with
 * explicit options lives on the settings page.
 */
export default function ThemeSwitcher({ className = "" }: { className?: string }) {
  const theme = usePreferences((s) => s.theme);
  const setPreference = usePreferences((s) => s.setPreference);

  const next = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length];
  const Icon =
    theme === "light" ? SunIcon : theme === "dark" ? MoonIcon : ComputerDesktopIcon;

  return (
    <button
      type="button"
      onClick={() => setPreference("theme", next)}
      aria-label={`Theme: ${LABEL[theme]}. Switch to ${LABEL[next]}`}
      title={`Theme: ${LABEL[theme]} (click for ${LABEL[next]})`}
      className={`p-1 rounded hover:bg-[var(--component-background-hover)] transition-colors inline-flex items-center justify-center [@media(pointer:coarse)]:size-11 ${className}`}
    >
      <Icon className="size-5" color="#6F7172" aria-hidden="true" />
    </button>
  );
}
