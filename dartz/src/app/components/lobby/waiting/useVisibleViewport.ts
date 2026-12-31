import { useEffect } from "react";

/**
 * The on-screen keyboard of phones lies over fixed elements. This publishes the part of the
 * screen above it as `--visible-height` and `--visible-bottom` on the element, and keeps the
 * focused field in view when the keyboard opens.
 */
export function useVisibleViewport(element: HTMLElement | null) {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!element || !viewport) return;

    let lastHeight = viewport.height;
    const update = () => {
      if (viewport.scale > 1.01) return; // zoomed in, not a keyboard
      element.style.setProperty("--visible-height", `${viewport.height}px`);
      element.style.setProperty("--visible-bottom", `${viewport.offsetTop + viewport.height}px`);
      if (viewport.height < lastHeight && element.contains(document.activeElement)) {
        const field = document.activeElement!;
        field.closest("form")?.scrollIntoView({ block: "nearest" });
        field.scrollIntoView({ block: "nearest" });
      }
      lastHeight = viewport.height;
    };

    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [element]);
}
