"use client";

import { useEffect, useRef } from "react";

/**
 * Runs `step` again and again while `enabled`, never two at once and at most
 * every `intervalMs`. Slow devices simply get fewer rounds. `isCurrent` turns
 * false when the loop has been stopped in the meantime.
 */
export function useLoop(enabled: boolean, intervalMs: number, step: (isCurrent: () => boolean) => Promise<void>): void {
  const latest = useRef(step);
  latest.current = step;

  useEffect(() => {
    if (!enabled) return;
    let running = true;
    let timer: ReturnType<typeof setTimeout>;
    const round = async () => {
      const started = performance.now();
      if (document.visibilityState === "visible") {
        try {
          await latest.current(() => running);
        } catch (error) {
          if (running) console.warn("Camera step failed", error);
        }
      }
      if (running) timer = setTimeout(round, Math.max(0, intervalMs - (performance.now() - started)));
    };
    void round();
    return () => {
      running = false;
      clearTimeout(timer);
    };
  }, [enabled, intervalMs]);
}
