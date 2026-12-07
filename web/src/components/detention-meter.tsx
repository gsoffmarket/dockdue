"use client";

import { useEffect, useState } from "react";
import { copy } from "@/copy";
import { Anchor, formatMicros, payout, Rounding, type Policy } from "@/lib/detention";
import { StatusMark } from "./status-mark";

/// DetentionMeter plays one example stop in about eight seconds: the truck checks in, free time runs
/// down, the detention clock runs up while the amount owed grows, both sides sign the departure, and the
/// reserve splits between carrier and broker. It plays once on load and rests on the receipt; reduced
/// motion shows the receipt at once. The amounts come from the same payout function the contract mirrors,
/// so the example cannot drift from the real formula.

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
  const [ms, setMs] = useState(0);
  const [play, setPlay] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setMs(SETTLED_MS);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      setMs(elapsed);
      if (elapsed < SETTLED_MS) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [play]);

  const { beat, dwellSeconds, owedMicros } = meterAt(ms);
  const free = examplePolicy.freeSeconds;
  const clockSeconds = beat === "arriving" || beat === "free" ? free - dwellSeconds : dwellSeconds - free;
  const settled = beat === "settled";
  const owed = formatMicros(owedMicros, 2);
  const returned = formatMicros(examplePolicy.maxPayoutMicros - owedMicros, 2);
  const paidShare = Number((owedMicros * 1000n) / examplePolicy.maxPayoutMicros) / 10;

  return (
    <figure className="card-highlight enter-settle p-6 md:p-8" style={{ "--d": "200ms" } as React.CSSProperties}>
      <figcaption className="sr-only">{m.summary}</figcaption>
      <div className="flex min-h-11 items-center justify-between gap-4">
        <p aria-hidden className="label">{m.label}</p>
        <button type="button" onClick={() => setPlay((n) => n + 1)} disabled={!settled} className="nav-link text-[14px] text-ash transition-colors hover:text-quartz disabled:invisible">
          {m.replay}
        </button>
      </div>
      <div aria-hidden>

        <div className="mt-4 flex items-center gap-6">
          <Dial dwellSeconds={dwellSeconds} />
          <div>
            <p className="text-[14px] text-ash">{beat === "arriving" || beat === "free" ? m.free : settled ? m.waited : m.detention}</p>
            <p className="display mt-1 text-[40px] tabular sm:text-[48px]">{hms(settled ? dwellSeconds - free : clockSeconds)}</p>
          </div>
        </div>

        <div className="mt-6 flex items-baseline justify-between border-t border-sapphire pt-5">
          <p className="text-[15px] text-mist">{settled ? m.paid : m.owed}</p>
          <p className="heading text-[28px] text-money tabular">
            {owed} <span className="text-[15px] text-ash">tUSD8</span>
          </p>
        </div>

        <ol className="mt-5 space-y-2.5 text-[14px]">
          <Event done={ms >= ARRIVED_MS} label={`${m.arrived} ${timeOfDay(0)}`} note={m.bothSigned} />
          <Event done={ms >= DEPARTED_MS} label={`${m.departed} ${timeOfDay(DWELL_SECONDS)}`} note={m.bothSigned} />
          <Event done={settled} label={m.settledBy} note={m.noInvoice} />
        </ol>

        <div className="mt-6">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full bg-money transition-[width] duration-700 ease-[var(--ease-enter)]" style={{ width: settled ? `${paidShare}%` : "0%" }} />
          </div>
          <div className="mt-2.5 flex justify-between text-[13px] text-ash tabular">
            <span>{settled ? `${owed} ${m.toCarrier}` : m.reserved}</span>
            <span>{settled ? `${returned} ${m.toBroker}` : `${formatMicros(examplePolicy.maxPayoutMicros, 2)} tUSD8`}</span>
          </div>
        </div>
      </div>
    </figure>
  );
}

/// Dial echoes the logo: a half dial whose first half is free time and second half is detention, with
/// one needle at the time the truck has spent at the dock.
function Dial({ dwellSeconds }: { dwellSeconds: number }) {
  const turn = Math.min(1, dwellSeconds / DIAL_SECONDS);
  const angle = Math.PI * (1 - turn);
  const tipX = 50 + 34 * Math.cos(angle);
  const tipY = 50 - 34 * Math.sin(angle);
  const detention = Math.max(0, turn - 0.5);
  return (
    <svg viewBox="0 0 100 56" className="w-[112px] shrink-0 sm:w-[132px]">
      <path d="M10 50A40 40 0 0 1 90 50" fill="none" stroke="rgb(255 255 255 / 0.12)" strokeWidth="7" strokeLinecap="round" />
      <path d="M50 10A40 40 0 0 1 90 50" fill="none" stroke="var(--color-money)" strokeWidth="7" strokeLinecap="round" pathLength={1} strokeDasharray={`${detention * 2} 1`} opacity={detention > 0 ? 1 : 0} />
      <line x1="50" y1="50" x2={tipX} y2={tipY} stroke="var(--color-quartz)" strokeWidth="4" strokeLinecap="round" />
      <circle cx="50" cy="50" r="5" fill="var(--color-quartz)" />
    </svg>
  );
}

function Event({ done, label, note }: { done: boolean; label: string; note: string }) {
  return (
    <li className={`flex flex-wrap items-center justify-between gap-x-4 transition-opacity duration-300 ${done ? "opacity-100" : "opacity-35"}`}>
      <StatusMark tone={done ? "paid" : "neutral"} label={label} />
      <span className="text-ash">{note}</span>
    </li>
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
