"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { copy } from "@/copy";

/// HeroScenes shows developers how one stop ends under each outcome as layered editor panels: the signed terms, the
/// dock times, and the agent's call with what the contract answers. The tabs follow the WAI-ARIA tabs
/// pattern, so arrow keys move between outcomes. One glass lens slides to the chosen tab and the changing
/// panels dissolve into the next outcome rather than snapping.

const sc = copy.landing.scenes;

type Line = readonly (readonly [string, string])[];

// A dark editor theme tuned for the black canvas. Each kind keeps at least 4.5:1 against the editor
// background, comments included, since the code is read, not decoration.
const tokenColor: Record<string, string> = {
  k: "text-[#c4a7ff]",
  f: "text-lilac",
  y: "text-[#9ed2ff]",
  s: "text-[#a8e6a1]",
  n: "text-[#ffc799]",
  e: "text-held",
  c: "italic text-[#8b8b94]",
  p: "text-[#d4d4d8]",
};

// Each file type gets the small badge an editor tab shows beside its name.
const fileBadge: Record<string, { mark: string; className: string }> = {
  json: { mark: "{}", className: "text-[#ffc799]" },
  log: { mark: "≡", className: "text-ash" },
  ts: { mark: "TS", className: "rounded-[3px] bg-[#3178c6] px-[3px] text-[9px] leading-[14px] text-white" },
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
      <div role="tablist" aria-label={sc.label} onKeyDown={onKey} className="glass inline-flex rounded-full p-1">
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
      <p className="muted mt-3 text-[13px]">
        {sc.note}
      </p>

      <div id="scene-panel" role="tabpanel" aria-labelledby={`scene-tab-${selected}`} className="relative isolate mt-6 grid grid-cols-12">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-[-10%] inset-y-[5%] -z-10"
          style={{ background: "radial-gradient(50% 50% at 40% 45%, rgb(133 166 233 / 0.16), transparent 70%)" }}
        />
        <Panel file={sc.files.terms} lines={sc.terms} className="col-span-12 sm:col-span-7 sm:col-start-1 sm:row-start-1" />
        <Panel swap={selected} file={sc.files.times} lines={scene.times} className="col-span-12 -mt-3 sm:col-span-7 sm:col-start-6 sm:row-start-1 sm:mt-24" />
        <Panel swap={selected} file={sc.files.call} lines={scene.call} className="col-span-12 -mt-3 sm:col-span-10 sm:col-start-2 sm:mt-4" />
      </div>
    </div>
  );
}

/// Panel is one editor window: a title bar with the window controls and the file's tab, then the code with
/// its line numbers. A panel whose swap value changes re-mounts only its code, so the next outcome dissolves
/// in while the window itself stays put.
function Panel({ file, lines, swap = 0, className }: { file: string; lines: readonly Line[]; swap?: number; className: string }) {
  const badge = fileBadge[file.split(".").pop() ?? ""];
  return (
    <figure className={`card overflow-hidden bg-[#0c0c0e] [--shadow-card:var(--shadow-float)] ${className}`}>
      <div className="flex h-10 items-end gap-4 border-b border-seam bg-[#151517] pl-4">
        <span aria-hidden className="flex h-full items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]/85" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]/85" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]/85" />
        </span>
        <figcaption className="-mb-px flex h-8 items-center gap-2 rounded-t-lg border-x border-t border-seam bg-[#0c0c0e] px-3 font-mono text-[12px] text-mist">
          {badge && (
            <span aria-hidden className={`font-semibold ${badge.className}`}>
              {badge.mark}
            </span>
          )}
          {file}
        </figcaption>
      </div>
      <pre className="overflow-x-auto py-4 pr-4 font-mono text-[12.5px] leading-[1.75]">
        <code key={swap} className="dissolve block">
          {lines.map((line, n) => (
            <span key={n} className="block whitespace-pre">
              <span aria-hidden className="mr-4 inline-block w-9 select-none border-r border-seam pr-3 text-right text-pewter">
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
