"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/// ScrollReveal lets each `.reveal` block rise and sharpen into place the first time it scrolls into view.
/// Blocks already on screen when the page loads are left alone, so nothing visible blinks out, and without
/// JavaScript or with reduced motion every block simply stands. It runs again on each route change.
export function ScrollReveal() {
  const pathname = usePathname();

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-shown", "");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    for (const block of document.querySelectorAll<HTMLElement>(".reveal:not([data-shown])")) {
      if (block.getBoundingClientRect().top < innerHeight) continue;
      block.setAttribute("data-waiting", "");
      observer.observe(block);
    }
    return () => observer.disconnect();
  }, [pathname]);

  return null;
}
