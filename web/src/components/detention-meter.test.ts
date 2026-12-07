import { describe, expect, it } from "vitest";
import { meterAt } from "@/components/detention-meter";

describe("meterAt", () => {
  it("owes nothing while free time runs", () => {
    const scene = meterAt(2000);
    expect(scene.beat).toBe("free");
    expect(scene.owedMicros).toBe(0n);
  });

  it("settles 1 h 36 min of detention at 75 an hour as 120 tUSD8", () => {
    const scene = meterAt(60_000);
    expect(scene.beat).toBe("settled");
    expect(scene.dwellSeconds).toBe(3 * 3600 + 36 * 60);
    expect(scene.owedMicros).toBe(120_000_000n);
  });

  it("grows what is owed only after free time ends", () => {
    expect(meterAt(4000).owedMicros).toBeGreaterThan(0n);
    expect(meterAt(4000).owedMicros).toBeLessThan(meterAt(5500).owedMicros);
  });
});
