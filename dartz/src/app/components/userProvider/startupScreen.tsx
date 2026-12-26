"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { LoadingSpinner } from "../loadingSpinner/loadingSpinner";

/** How long we wait before admitting that the server may be cold-starting. */
const SLOW_AFTER_MS = 5000;

/** Branded splash shown while the session is being restored. */
export function StartupScreen() {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(t);
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center gap-6 h-screen px-6 text-center bg-[var(--background)]"
    >
      <Image
        src="/images/dartz-logo.svg"
        width={180}
        height={90}
        alt="Dartz"
        priority
        className="dz-logo animate-pulse"
      />
      <LoadingSpinner label="Getting things ready…" />
      <p
        className={`max-w-xs text-sm text-[var(--font-color-muted)] transition-opacity duration-500 ${
          slow ? "opacity-100" : "opacity-0"
        }`}
      >
        {slow
          ? "The server is waking up, which can take up to a minute after a quiet period. Hang tight!"
          : ""}
      </p>
    </div>
  );
}
