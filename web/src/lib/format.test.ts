import { describe, expect, it } from "vitest";
import { span, utc } from "./format";

describe("span", () => {
  it.each([
    [0, "0 s"],
    [45, "45 s"],
    [120, "2 min"],
    [200, "3 min 20 s"],
    [3600, "1 h"],
    [86_400, "24 h"],
    [3661n, "1 h 1 min 1 s"],
  ])("renders %s seconds as %s", (input, expected) => {
    expect(span(input), `span(${input})`).toBe(expected);
  });
});

describe("utc", () => {
  it("renders a unix timestamp in UTC without milliseconds", () => {
    expect(utc(1_796_643_656n)).toBe("2026-12-07 11:40:56 UTC");
  });
});
