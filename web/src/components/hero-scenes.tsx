"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { copy } from "@/copy";

/// HeroScenes shows how one stop ends under each outcome as layered editor panels: the signed terms, the
/// dock times, and the agent's call with what the contract answers. The tabs follow the WAI-ARIA tabs
/// pattern, so arrow keys move between outcomes. One glass lens slides to the chosen tab and the changing
/// panels dissolve into the next outcome rather than snapping.

const sc = copy.landing.scenes;

type Line = readonly (readonly [string, string])[];

const tokenColor: Record<string, string> = {
  k: "text-rose",
  s: "text-sky",
  c: "text-steel",
  p: "text-mist",
};

export function HeroScenes() {
  const [selected, setSelected] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const scene = sc.tabs[selected];
  const [lens, setLens] = useState<{ left: number; width: number; moved: boolean }>();

  useLayoutEffect(() => {
    const place = () => {
      const tab = tabs.current[selected];
      if (tab) setLens((was) => ({ left: tab.offsetLeft, width: tab.offsetWidth, moved: was !== undefined }));
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [selected]);

  function onKey(event: React.KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = (selected + step + sc.tabs.length) % sc.tabs.length;
    setSelected(next);
    tabs.current[next]?.focus();
  }

  return (
    <div>
      <div role="tablist" aria-label={sc.label} onKeyDown={onKey} className="glass enter inline-flex rounded-full p-1" style={delay(120)}>
        {lens && (
          <span
            aria-hidden
            className="absolute left-0 top-1 bottom-1 rounded-full bg-white/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.22),0_2px_10px_rgb(0_0_0/0.35)]"
            style={{
              width: lens.width,
              transform: `translateX(${lens.left}px)`,
              transition: lens.moved ? "transform 240ms var(--ease-travel), width 240ms var(--ease-travel)" : "none",
            }}
          />
        )}
        {sc.tabs.map((tab, i) => (
          <button
            key={tab.name}
            ref={(node) => {
              tabs.current[i] = node;
            }}
            id={`scene-tab-${i}`}
            type="button"
            role="tab"
            aria-selected={i === selected}
            aria-controls="scene-panel"
            tabIndex={i === selected ? 0 : -1}
            onClick={() => setSelected(i)}
            className="relative min-h-11 rounded-full px-4 text-[14px] font-medium text-ash transition-colors duration-150 hover:text-quartz aria-selected:text-quartz sm:px-5"
          >
            {tab.name}
          </button>
        ))}
      </div>
      <p className="muted enter mt-3 text-[13px]" style={delay(160)}>
        {sc.note}
      </p>

      <div id="scene-panel" role="tabpanel" aria-labelledby={`scene-tab-${selected}`} className="relative isolate mt-6 grid grid-cols-12">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-[-10%] inset-y-[5%] -z-10"
          style={{ background: "radial-gradient(45% 50% at 35% 40%, rgb(98 95 255 / 0.38), transparent 70%), radial-gradient(35% 40% at 75% 75%, rgb(255 125 218 / 0.26), transparent 70%)" }}
        />
        <Panel file={sc.files.terms} lines={sc.terms} enterMs={200} className="col-span-12 sm:col-span-7 sm:col-start-1 sm:row-start-1" />
        <Panel swap={selected} file={sc.files.times} lines={scene.times} enterMs={320} className="col-span-12 -mt-3 sm:col-span-7 sm:col-start-6 sm:row-start-1 sm:mt-24" />
        <Panel swap={selected} file={sc.files.call} lines={scene.call} enterMs={440} className="col-span-12 -mt-3 sm:col-span-10 sm:col-start-2 sm:mt-4" />
      </div>

      <div className="enter mt-8 flex justify-center" style={delay(560)}>
        <Link href="/proof" className="btn btn-accent">
          {sc.proof}
        </Link>
      </div>
    </div>
  );
}

/// Panel is one editor window. A panel whose swap value changes re-mounts only its code, so the next outcome
/// dissolves in while the window itself stays put.
function Panel({ file, lines, enterMs, swap = 0, className }: { file: string; lines: readonly Line[]; enterMs: number; swap?: number; className: string }) {
  return (
    <figure className={`card enter-settle overflow-hidden [--shadow-card:var(--shadow-float)] ${className}`} style={delay(enterMs)}>
      <figcaption className="border-b border-seam px-4 py-2.5 text-[13px] text-ash">{file}</figcaption>
      <pre className="overflow-x-auto p-4 font-mono text-[12.5px] leading-[1.7]">
        <code key={swap} className="dissolve block">
          {lines.map((line, n) => (
            <span key={n} className="block whitespace-pre">
              <span aria-hidden className="mr-4 inline-block w-3 select-none text-right text-slate">
                {n + 1}
              </span>
              {line.map(([kind, text], t) => (
                <span key={t} className={tokenColor[kind]}>
                  {text}
                </span>
              ))}
            </span>
          ))}
        </code>
      </pre>
    </figure>
  );
}

function delay(ms: number) {
  return { "--d": `${ms}ms` } as React.CSSProperties;
}
