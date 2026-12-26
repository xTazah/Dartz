"use client";

import { useEffect, useRef } from "react";
import { toast } from "sonner";
import type { VisionClient } from "@/app/vision/types";

/** The engine's worker, started on first use and stopped with the component. */
export function useVision(): () => Promise<VisionClient> {
  const client = useRef<Promise<VisionClient> | null>(null);

  useEffect(
    () => () => {
      client.current?.then((c) => c.dispose()).catch(() => {});
      client.current = null;
    },
    []
  );

  const get = useRef(() => {
    client.current ??= import("@/app/vision/visionClient")
      .then((m) => m.createVisionClient())
      .catch((error) => {
        client.current = null; // so that the next round tries again
        toast.error("Camera scoring couldn't be loaded. Check your connection.", { id: "vision" });
        throw error;
      });
    return client.current;
  });
  return get.current;
}
