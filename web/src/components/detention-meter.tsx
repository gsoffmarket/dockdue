"use client";

import { useEffect, useRef, useState } from "react";
import { copy } from "@/copy";
import { Anchor, formatMicros, payout, Rounding, type Policy } from "@/lib/detention";

/// DetentionMeter plays one example stop in about eight seconds, laid out as a product window: the dial
/// and clock, the signed events as they happen, and the reserve splitting into a receipt. It plays the
/// first time it is mostly on screen, since a scene that runs on load finishes before a visitor scrolls to
/// it, then rests on the receipt; reduced motion shows the receipt at once. The amounts come from the same
/// payout function the contract mirrors, so the example cannot drift from the real formula.

const m = copy.landing.meter;

const HOUR = 3600;
const ARRIVAL_SECONDS = 8 * HOUR;
const DWELL_SECONDS = 3 * HOUR + 36 * 60;
const DIAL_SECONDS = 4 * HOUR;

export const examplePolicy: Policy = {
  anchorMode: Anchor.Arrival,
  roundingMode: Rounding.Prorate,
  appointmentAt: BigInt(ARRIVAL_SECONDS),
  freeSeconds: 2 * HOUR,
  billableWindowSeconds: 6 * HOUR,
  roundingIncrementSec: 60,
  rateMicrosPerHour: 75_000_000n,
  maxPayoutMicros: 300_000_000n,
};

// Milliseconds into the scene at which each beat ends.
const ARRIVED_MS = 700;
const FREE_ENDS_MS = 3300;
const DETENTION_ENDS_MS = 6100;
const DEPARTED_MS = 6700;
const SETTLED_MS = 7400;

export type Beat = "arriving" | "free" | "detention" | "departed" | "settled";

/// meterAt is the scene at a moment: which beat it is in, how long the truck has been at the dock, and
/// what is owed so far. Story time runs linearly within each beat.
export function meterAt(ms: number): { beat: Beat; dwellSeconds: number; owedMicros: bigint } {
  const free = examplePolicy.freeSeconds;
  const along = (from: number, to: number) => Math.min(1, Math.max(0, (ms - from) / (to - from)));
  const dwellSeconds =
    ms < ARRIVED_MS ? 0
    : ms < FREE_ENDS_MS ? Math.round(free * along(ARRIVED_MS, FREE_ENDS_MS))
    : Math.round(free + (DWELL_SECONDS - free) * along(FREE_ENDS_MS, DETENTION_ENDS_MS));
  const arrival = BigInt(ARRIVAL_SECONDS);
  const owedMicros = payout(examplePolicy, arrival, arrival + BigInt(dwellSeconds));
  const beat: Beat =
    ms < ARRIVED_MS ? "arriving"
    : ms < FREE_ENDS_MS ? "free"
    : ms < DETENTION_ENDS_MS ? "detention"
    : ms < SETTLED_MS ? "departed"
    : "settled";
  return { beat, dwellSeconds, owedMicros };
}

export function DetentionMeter() {
  const window_ = useRef<HTMLElement>(null);
  const [ms, setMs] = useState(0);
  const [play, setPlay] = useState(0);

  useEffect(() => {
    const node = window_.current;
    if (!node) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setMs(SETTLED_MS);
      return;
    }
    let frame = 0;
    const run = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const elapsed = now - start;
        setMs(elapsed);
        if (elapsed < SETTLED_MS) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    if (play > 0) {
      run();
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        run();
      },
      { threshold: 0.45 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [play]);

  const { beat, dwellSeconds, owedMicros } = meterAt(ms);
  const free = examplePolicy.freeSeconds;
  const running = beat === "detention" || beat === "departed";
  const settled = beat === "settled";
  const clockSeconds = beat === "arriving" || beat === "free" ? free - dwellSeconds : dwellSeconds - free;
  const paidShare = Number((owedMicros * 1000n) / examplePolicy.maxPayoutMicros) / 10;
  const events = [
    { done: ms >= ARRIVED_MS, label: m.arrived, at: timeOfDay(0), note: m.bothSigned },
    { done: ms >= FREE_ENDS_MS, label: m.freeEnds, at: timeOfDay(free), note: m.rateNote },
    { done: ms >= DEPARTED_MS, label: m.departed, at: timeOfDay(DWELL_SECONDS), note: m.bothSigned },
    { done: settled, label: m.settledBy, at: m.minutesLater, prose: true, note: m.noInvoice },
  ];

  return (
    <figure ref={window_} className="card-highlight enter-settle overflow-hidden" style={{ "--d": "200ms" } as React.CSSProperties}>
      <figcaption className="sr-only">{m.summary}</figcaption>
      <div className="flex h-12 items-center justify-between gap-4 border-b border-seam px-5">
        <span aria-hidden className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
        </span>
        <p aria-hidden className="text-[13px] text-ash">{m.label}</p>
        <button type="button" onClick={() => setPlay((n) => n + 1)} disabled={!settled} className="nav-link min-h-11 text-[13px] text-ash transition-colors hover:text-quartz disabled:invisible">
          {m.replay}
        </button>
      </div>

      <div aria-hidden className="grid md:grid-cols-2 lg:grid-cols-[1.15fr_1fr_1fr]">
        <div className="flex flex-col items-center justify-center px-6 py-10">
          <Dial dwellSeconds={dwellSeconds} />
          <p className="mt-5 text-[14px] text-ash">{running ? m.detention : settled ? m.waited : m.free}</p>
          <p className="display mt-1 text-[52px] tabular">{hms(clockSeconds)}</p>
        </div>

        <ol className="relative border-t border-seam px-6 py-8 md:border-l md:border-t-0">
          {events.map((event, i) => (
            <li key={event.label} className="relative pb-6 pl-7 last:pb-0">
              {i < events.length - 1 && <span className={`absolute left-[4px] top-4 h-full w-px transition-colors duration-500 ${events[i + 1].done ? "bg-money" : "bg-white/12"}`} />}
              <span className={`absolute left-0 top-[6px] h-[9px] w-[9px] rounded-full transition-colors duration-300 ${event.done ? "bg-money" : "border-[1.5px] border-white/25"}`} />
              <p className="flex items-baseline justify-between gap-3 text-[15px]">
                <span className={`transition-colors duration-300 ${event.done ? "text-quartz" : "text-pewter"}`}>{event.label}</span>
                <span className={`text-ash tabular ${"prose" in event ? "text-[13px]" : "font-mono text-[12.5px]"}`}>{event.at}</span>
              </p>
              <p className="mt-0.5 text-[13px] text-ash">{event.note}</p>
            </li>
          ))}
        </ol>

        <div className="flex flex-col border-t border-seam px-6 py-8 md:col-span-2 lg:col-span-1 lg:border-l lg:border-t-0">
          <p className="text-[14px] text-ash">{settled ? m.paid : m.owed}</p>
          <p className="display mt-2 text-[48px] text-money tabular">
            {formatMicros(owedMicros, 2)}
            <span className="ml-2 align-middle text-[15px] font-normal tracking-normal text-ash">tUSD8</span>
          </p>
          <div className="mt-auto pt-8">
            <div className="flex h-3 overflow-hidden rounded-full bg-white/8">
              <div className="h-full rounded-full bg-money transition-[width] duration-700 ease-[var(--ease-enter)]" style={{ width: settled ? `${paidShare}%` : "0%" }} />
            </div>
            <dl className="mt-4 space-y-2 text-[14px] tabular">
              <Split label={m.reserved} value={examplePolicy.maxPayoutMicros} />
              <Split label={m.toCarrier} value={settled ? owedMicros : null} mark="bg-money" />
              <Split label={m.toBroker} value={settled ? examplePolicy.maxPayoutMicros - owedMicros : null} mark="bg-white/25" />
            </dl>
          </div>
        </div>
      </div>
    </figure>
  );
}

function Split({ label, value, mark }: { label: string; value: bigint | null; mark?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="flex items-center gap-2 text-ash">
        {mark && <span className={`h-2 w-2 rounded-full ${mark}`} />}
        {label}
      </dt>
      <dd className="text-mist">{value === null ? "-" : formatMicros(value, 2)}</dd>
    </div>
  );
}

/// Dial is the logo's half dial at instrument size: hour ticks across four hours, the first two free and
/// dim, detention filling in the accent, and the logo's lilac needle and pivot.
function Dial({ dwellSeconds }: { dwellSeconds: number }) {
  const turn = Math.min(1, dwellSeconds / DIAL_SECONDS);
  const point = (t: number, r: number) => [100 - r * Math.cos(Math.PI * t), 100 - r * Math.sin(Math.PI * t)] as const;
  const [tipX, tipY] = point(turn, 62);
  const detention = Math.max(0, turn - 0.5) * 2;
  return (
    <svg viewBox="0 0 200 112" className="w-[220px] max-w-full">
      <path d="M20 100A80 80 0 0 1 180 100" fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="10" strokeLinecap="round" />
      <path d="M100 20A80 80 0 0 1 180 100" fill="none" stroke="var(--color-money)" strokeWidth="10" strokeLinecap="round" pathLength={1} strokeDasharray={`${detention} 1`} opacity={detention > 0 ? 1 : 0} />
      {[0, 0.25, 0.5, 0.75, 1].map((t) => {
        const [x1, y1] = point(t, 66);
        const [x2, y2] = point(t, 72);
        return <line key={t} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgb(255 255 255 / 0.35)" strokeWidth="1.5" strokeLinecap="round" />;
      })}
      <line x1="100" y1="100" x2={tipX} y2={tipY} stroke="var(--color-lilac)" strokeWidth="6" strokeLinecap="round" />
      <circle cx="100" cy="100" r="7" fill="var(--color-lilac)" />
    </svg>
  );
}

function hms(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(s / HOUR)}:${pad(Math.floor((s % HOUR) / 60))}:${pad(s % 60)}`;
}

function timeOfDay(afterArrivalSeconds: number): string {
  const s = ARRIVAL_SECONDS + afterArrivalSeconds;
  return `${String(Math.floor(s / HOUR)).padStart(2, "0")}:${String(Math.floor((s % HOUR) / 60)).padStart(2, "0")}`;
}
