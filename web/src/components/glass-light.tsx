"use client";

import { useEffect } from "react";

const GLASS = ".glass, .card, .card-highlight";

/// GlassLight lets the light on glass surfaces follow the pointer. One listener for the whole page writes
/// the pointer's position into the hovered pane's --mx and --my, at most once a frame; the CSS draws the
/// pool of light and the bright spot on the rim. Touch and reduced motion get the resting glass.
export function GlassLight() {
  useEffect(() => {
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let last: PointerEvent | undefined;
    let lit: HTMLElement | null | undefined;
    const paint = () => {
      frame = 0;
      const pane = (last?.target as Element | null)?.closest<HTMLElement>(GLASS);
      if (lit && lit !== pane) {
        lit.style.removeProperty("--mx");
        lit.style.removeProperty("--my");
      }
      lit = pane;
      if (!last || !pane) return;
      const box = pane.getBoundingClientRect();
      pane.style.setProperty("--mx", `${last.clientX - box.left}px`);
      pane.style.setProperty("--my", `${last.clientY - box.top}px`);
    };
    const onMove = (event: PointerEvent) => {
      last = event;
      frame ||= requestAnimationFrame(paint);
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      document.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
    };
  }, []);
  return null;
}
