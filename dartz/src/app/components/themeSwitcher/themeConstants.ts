// Server-safe constants (no "use client") so the root layout can import them.

export type ResolvedTheme = "light" | "dark";

/** Must match --background in globals.css (used for the browser/PWA chrome colour). */
export const THEME_COLORS: Record<ResolvedTheme, string> = {
  dark: "#17181a",
  light: "#f1f3f5",
};

export const DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * Runs before first paint (inlined into <head>) so the right theme is on <html>
 * before React hydrates. Reads the same localStorage entry as the preferences store.
 */
export const THEME_INIT_SCRIPT = `(function(){var d=document.documentElement;try{var t="system";var raw=localStorage.getItem("dartz-preferences");if(raw){var p=JSON.parse(raw);if(p&&p.state&&p.state.theme)t=p.state.theme}var dark=t==="dark"||(t!=="light"&&window.matchMedia("${DARK_QUERY}").matches);d.classList.add(dark?"dark":"light");d.style.colorScheme=dark?"dark":"light"}catch(e){d.classList.add("dark")}})();`;
