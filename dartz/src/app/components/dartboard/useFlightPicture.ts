import { useEffect, useState } from "react";

/** Decoded pictures, so that only the first dart with a picture has to wait for it. */
const loaded = new Map<string, HTMLImageElement>();
const MAX_LOADED = 32;

/** The decoded picture, or null while it loads, if it is broken or if there is none. */
export function useFlightPicture(src: string | null): HTMLImageElement | null {
  const [own, setOwn] = useState<{ src: string; image: HTMLImageElement } | null>(null);

  useEffect(() => {
    if (!src || loaded.has(src)) return;
    let current = true;
    const image = new Image();
    image.onload = () => {
      if (loaded.size >= MAX_LOADED) loaded.clear();
      loaded.set(src, image);
      if (current) setOwn({ src, image });
    };
    image.src = src;
    return () => {
      current = false;
    };
  }, [src]);

  if (!src) return null;
  return loaded.get(src) ?? (own?.src === src ? own.image : null);
}
