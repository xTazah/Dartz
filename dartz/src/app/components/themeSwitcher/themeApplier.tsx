"use client";

import { useEffect } from "react";
import { Toaster } from "sonner";
import { usePreferences } from "@/app/utils/preferencesStore";
import { DARK_QUERY } from "./themeConstants";
import { applyResolvedTheme, resolveTheme, useResolvedTheme } from "./themeUtils";

/** Keeps <html> in sync with the stored theme preference and the OS setting. */
export function ThemeApplier() {
  const pref = usePreferences((s) => s.theme);

  // Resolve inside the effect rather than from useResolvedTheme(): that hook
  // starts as "dark" for hydration, which would briefly undo the class the
  // inline init script already put on <html> for light-theme users.
  useEffect(() => {
    applyResolvedTheme(resolveTheme(pref));
    if (pref !== "system" || !window.matchMedia) return;
    const mq = window.matchMedia(DARK_QUERY);
    const onChange = () => applyResolvedTheme(mq.matches ? "dark" : "light");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);

  return null;
}

/** Toast container that follows the active theme. */
export function ThemedToaster() {
  const theme = useResolvedTheme();
  return (
    <Toaster
      theme={theme}
      toastOptions={{
        className:
          "!bg-[var(--component-background)] !text-[rgb(var(--foreground-rgb))] !border-[var(--component-outline)]",
        classNames: {
          closeButton:
            "!size-6 !bg-[var(--component-background)] !text-[rgb(var(--foreground-rgb))] !border !border-solid !border-[var(--font-color-muted)] shadow-sm hover:!bg-[var(--primary)] hover:!border-[var(--primary)] hover:!text-[var(--on-primary)]",
        },
      }}
      closeButton
    />
  );
}
