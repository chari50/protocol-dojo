import { describe, expect, it } from "vitest";
import { busyShare, busyWari, requestsPerSecond } from "./incident";

describe("read load on a device (8-1)", () => {
  it("is requests × seconds ÷ interval, exact for tenths of a second", () => {
    expect(busyShare(5, 2, 0.2)).toBe(0.5);
    expect(busyShare(40, 2, 0.05)).toBe(1);
    expect(busyShare(3, 10, 0.1)).toBe(0.03);
  });

  it("is shown in 割, rounded to one decimal", () => {
    expect(busyWari(5, 2, 0.2)).toBe(5);
    expect(busyWari(40, 2, 0.05)).toBe(10);
    expect(busyWari(40, 60, 0.05)).toBe(0.3);
    expect(busyWari(8, 4, 0.25)).toBe(5);
    expect(busyWari(80, 2, 0.05)).toBe(20); // over 10 割: more than the device can answer
  });

  it("counts questions per second like the product's load estimate (per tick ÷ interval)", () => {
    expect(requestsPerSecond(40, 2)).toBe(20);
    expect(requestsPerSecond(40, 60)).toBeCloseTo(0.667, 3);
  });

  it("rejects inputs that are not a load", () => {
    expect(() => busyWari(1.5, 2, 0.2)).toThrow(RangeError);
    expect(() => busyWari(5, 0, 0.2)).toThrow(RangeError);
    expect(() => busyWari(5, 2, 0)).toThrow(RangeError);
  });
});
