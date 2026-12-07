/// Detention payout, ported line for line from contracts/src/DetentionMath.sol.
/// Both are checked against the same hand-worked vectors (detention.test.ts and DetentionMath.t.sol),
/// so what a screen previews is what the contract pays. Money is bigint micro-tUSD8; times are UTC seconds.

export const Anchor = { Arrival: 0, Appointment: 1, LaterOf: 2 } as const;
export const Rounding = { Prorate: 0, Floor: 1, Ceil: 2, Nearest: 3 } as const;

/// Policy is the subset of agreed terms the formula reads.
export interface Policy {
  anchorMode: number;
  roundingMode: number;
  appointmentAt: bigint;
  freeSeconds: number;
  billableWindowSeconds: number;
  roundingIncrementSec: number;
  rateMicrosPerHour: bigint;
  maxPayoutMicros: bigint;
}

const max = (a: bigint, b: bigint) => (a > b ? a : b);
const min = (a: bigint, b: bigint) => (a < b ? a : b);

/// billableSeconds returns payable waiting time after anchoring, free time, the window and rounding.
export function billableSeconds(p: Policy, arrival: bigint, departure: bigint): bigint {
  if (departure < arrival) throw new Error(`departure ${departure} is before arrival ${arrival}`);
  const anchor =
    p.anchorMode === Anchor.Arrival ? arrival : p.anchorMode === Anchor.Appointment ? p.appointmentAt : max(arrival, p.appointmentAt);
  const window = BigInt(p.billableWindowSeconds);
  const start = anchor + BigInt(p.freeSeconds);
  const end = min(departure, start + window);
  const from = max(start, arrival);
  if (end <= from) return 0n;
  const raw = end - from;

  const inc = BigInt(p.roundingIncrementSec);
  let rounded: bigint;
  if (p.roundingMode === Rounding.Prorate) rounded = raw;
  else if (p.roundingMode === Rounding.Floor) rounded = (raw / inc) * inc;
  else if (p.roundingMode === Rounding.Ceil) rounded = ((raw + inc - 1n) / inc) * inc;
  else rounded = ((raw + inc / 2n) / inc) * inc;

  return min(rounded, window);
}

/// payout returns what the carrier is owed, never more than the cap.
export function payout(p: Policy, arrival: bigint, departure: bigint): bigint {
  return min((p.rateMicrosPerHour * billableSeconds(p, arrival, departure)) / 3600n, p.maxPayoutMicros);
}

/// formatMicros renders micro-tUSD8 as a fixed six-decimal string, never through floating point.
export function formatMicros(micros: bigint, decimals = 6): string {
  const negative = micros < 0n;
  const abs = negative ? -micros : micros;
  const whole = abs / 1_000_000n;
  const fraction = (abs % 1_000_000n).toString().padStart(6, "0").slice(0, decimals);
  return `${negative ? "-" : ""}${whole.toLocaleString("en-US")}${decimals > 0 ? `.${fraction}` : ""}`;
}

/// parseMicros reads a decimal tUSD8 amount typed by a person. It rejects more than six decimals,
/// signs, exponents and anything that is not plain digits.
export function parseMicros(text: string): bigint {
  const match = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(text.trim());
  if (!match) throw new Error(`"${text}" is not an amount: use digits and up to six decimals, like 2.5`);
  return BigInt(match[1]) * 1_000_000n + BigInt((match[2] ?? "").padEnd(6, "0"));
}
