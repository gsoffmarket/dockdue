import { formatMicros } from "./detention";

export function shortHex(hex: string, head = 6, tail = 4): string {
  return hex.length <= head + tail + 2 ? hex : `${hex.slice(0, head + 2)}…${hex.slice(-tail)}`;
}

export function amount(micros: bigint | null | undefined): string {
  return micros === null || micros === undefined ? "-" : formatMicros(micros);
}

export function seconds(ms: number | null | undefined): string {
  return ms === null || ms === undefined ? "-" : `${(ms / 1000).toFixed(1)} s`;
}

/// clock renders whole seconds as mm:ss.
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/// utc renders a unix timestamp in seconds as "2026-12-07 08:31:05 UTC".
export function utc(unixSeconds: bigint | number): string {
  return `${new Date(Number(unixSeconds) * 1000).toISOString().replace("T", " ").slice(0, 19)} UTC`;
}

/// span renders a duration in whole seconds as "3 min 20 s", "45 s" or "2 h".
export function span(totalSeconds: bigint | number): string {
  const s = Number(totalSeconds);
  const parts = [[Math.floor(s / 3600), "h"], [Math.floor((s % 3600) / 60), "min"], [s % 60, "s"]] as const;
  const shown = parts.filter(([n]) => n > 0).map(([n, unit]) => `${n} ${unit}`);
  return shown.length ? shown.join(" ") : "0 s";
}
