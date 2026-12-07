"use client";

import { useEffect, useRef, useState } from "react";

/// StepFlow is the list of settlement steps. The pulse along its line plays once, the first time the
/// list is mostly on screen, so every visitor sees it, touch included, and it never loops.
export function StepFlow({ className, children }: { className: string; children: React.ReactNode }) {
  const list = useRef<HTMLOListElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const node = list.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setSeen(true);
        observer.disconnect();
      },
      { threshold: 0.6 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <ol ref={list} data-seen={seen || undefined} className={`flow ${className}`}>
      {children}
    </ol>
  );
}
