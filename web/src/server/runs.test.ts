import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { visitorHash } from "./runs";

const SECRET = "a".repeat(64);
const DAY = new Date("2026-12-07T10:00:00Z");

describe("visitorHash", () => {
  it("cannot be recomputed from the IP and date alone", () => {
    const unkeyed = createHash("sha256").update("2026-12-07:203.0.113.7").digest("hex");
    expect(visitorHash(SECRET, "203.0.113.7", DAY)).not.toBe(unkeyed);
  });

  it("is stable for one visitor within a UTC day", () => {
    const later = new Date("2026-12-07T23:59:59Z");
    expect(visitorHash(SECRET, "203.0.113.7", later)).toBe(visitorHash(SECRET, "203.0.113.7", DAY));
  });

  it("changes across days and across secrets", () => {
    const next = new Date("2026-12-08T00:00:00Z");
    const base = visitorHash(SECRET, "203.0.113.7", DAY);
    expect(visitorHash(SECRET, "203.0.113.7", next)).not.toBe(base);
    expect(visitorHash("b".repeat(64), "203.0.113.7", DAY)).not.toBe(base);
  });
});
