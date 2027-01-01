"use client";

import { useEffect } from "react";

/** Keeps the screen on. The browser drops the lock whenever the page is hidden, so it is taken again on return. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stale = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (stale) void next.release();
        else lock = next;
      } catch {
        // Low battery mode refuses it; the screen then just dims.
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      stale = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, [active]);
}
