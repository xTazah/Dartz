"use client";

import { useEffect, useState } from "react";
import { usePreferences, ThemePreference } from "@/app/utils/preferencesStore";
import { DARK_QUERY, THEME_COLORS, ResolvedTheme } from "./themeConstants";

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === "light" || pref === "dark") return pref;
  if (typeof window === "undefined" || !window.matchMedia) return "dark";
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

/** Writes the resolved theme to <html> and the theme-color meta tags. */
export function applyResolvedTheme(theme: ResolvedTheme) {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(theme);
  root.style.colorScheme = theme;
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((m) => m.setAttribute("content", THEME_COLORS[theme]));
}

/** The theme currently in effect, following the OS setting when preference is "system". */
export function useResolvedTheme(): ResolvedTheme {
  const pref = usePreferences((s) => s.theme);
  // Starts as "dark" on server and client alike to avoid a hydration mismatch;
  // the effect below swaps in the real value right after mount.
  const [resolved, setResolved] = useState<ResolvedTheme>("dark");

  useEffect(() => {
    setResolved(resolveTheme(pref));
    if (pref !== "system" || !window.matchMedia) return;
    const mq = window.matchMedia(DARK_QUERY);
    const onChange = () => setResolved(mq.matches ? "dark" : "light");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);

  return resolved;
}
