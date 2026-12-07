import { describe, expect, it } from "vitest";
import { Anchor, Rounding, billableSeconds, formatMicros, parseMicros, payout, type Policy } from "./detention";

// Same hand-worked vectors as contracts/test/DetentionMath.t.sol.
const H = 3600n;
const TEN = 1_800_036_000n;

function policy(anchorMode: number, roundingMode: number, increment: number, free: number, window: number, cap: bigint): Policy {
  return {
    anchorMode,
    roundingMode,
    appointmentAt: TEN,
    freeSeconds: free,
    billableWindowSeconds: window,
    roundingIncrementSec: increment,
    rateMicrosPerHour: 40_000_000n,
    maxPayoutMicros: cap,
  };
}

describe("payout", () => {
  const cases: [string, Policy, bigint, bigint, bigint][] = [
    ["appointment anchor with early arrival", policy(Anchor.Appointment, Rounding.Prorate, 1, 7200, 18000, 200_000_000n), TEN - 300n, TEN + 3n * H + 1800n, 60_000_000n],
    ["no wait beyond free time", policy(Anchor.Arrival, Rounding.Prorate, 1, 7200, 18000, 200_000_000n), TEN, TEN + 2n * H, 0n],
    ["long stop limited by window and cap", policy(Anchor.Arrival, Rounding.Prorate, 1, 7200, 18000, 200_000_000n), TEN, TEN + 9n * H, 200_000_000n],
    ["ceil rounds 61 s to a quarter hour", policy(Anchor.Arrival, Rounding.Ceil, 900, 0, 18000, 200_000_000n), TEN, TEN + 61n, 10_000_000n],
    ["floor drops 899 s", policy(Anchor.Arrival, Rounding.Floor, 900, 0, 18000, 200_000_000n), TEN, TEN + 899n, 0n],
    ["nearest rounds 450 s up", policy(Anchor.Arrival, Rounding.Nearest, 900, 0, 18000, 200_000_000n), TEN, TEN + 450n, 10_000_000n],
    ["nearest rounds 449 s down", policy(Anchor.Arrival, Rounding.Nearest, 900, 0, 18000, 200_000_000n), TEN, TEN + 449n, 0n],
    ["prorate one second", policy(Anchor.Arrival, Rounding.Prorate, 1, 0, 18000, 200_000_000n), TEN, TEN + 1n, 11_111n],
    ["cap below formula pays the cap", policy(Anchor.Arrival, Rounding.Prorate, 1, 0, 18000, 50_000_000n), TEN, TEN + H + 1800n, 50_000_000n],
    ["late arrival bills only from arrival", policy(Anchor.Appointment, Rounding.Prorate, 1, 1800, 18000, 200_000_000n), TEN + H, TEN + 2n * H, 40_000_000n],
  ];

  it.each(cases)("%s", (_name, p, arrival, departure, want) => {
    expect(payout(p, arrival, departure)).toBe(want);
  });

  it("pays exactly 1 tUSD8 for ten payable seconds on the controlled demo terms", () => {
    const demo: Policy = { ...policy(Anchor.Arrival, Rounding.Prorate, 1, 10, 50, 2_000_000n), rateMicrosPerHour: 360_000_000n };
    expect(payout(demo, TEN, TEN + 20n)).toBe(1_000_000n);
    expect(billableSeconds(demo, TEN, TEN + 9n)).toBe(0n);
  });

  it("rejects departure before arrival", () => {
    expect(() => payout(policy(0, 0, 1, 0, 60, 1n), TEN, TEN - 1n)).toThrow(/before arrival/);
  });
});

describe("amounts", () => {
  it("formats micro-units without floating point", () => {
    expect(formatMicros(1_000_000n)).toBe("1.000000");
    expect(formatMicros(11_111n)).toBe("0.011111");
    expect(formatMicros(1_234_567_000_000n, 2)).toBe("1,234,567.00");
  });

  it.each([["2", 2_000_000n], ["2.5", 2_500_000n], ["0.000001", 1n]])("parses %s", (text, want) => {
    expect(parseMicros(text)).toBe(want);
  });

  it.each(["1e6", "-1", "1.0000001", "", "1,5", "0x10"])("rejects %s", (text) => {
    expect(() => parseMicros(text)).toThrow(/not an amount/);
  });
});
