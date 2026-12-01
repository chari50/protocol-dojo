import { describe, expect, it } from "vitest";
import {
  backoffSeconds,
  distinctHosts,
  GATEWAY_TARGET_FAILED,
  holdSeconds,
  roundWaits,
  serialRead,
} from "./serial";

const LINE = [
  { name: "PM-21", unitId: 1, answers: true },
  { name: "PM-22", unitId: 2, answers: true },
  { name: "PM-23", unitId: 3, answers: true },
];

describe("serial line behind a converter", () => {
  it("counts destinations: one converter is one IP for every meter behind it", () => {
    expect(distinctHosts(["192.0.2.50", "192.0.2.50", "192.0.2.50"])).toBe(1);
    expect(distinctHosts(["192.0.2.35", "192.0.2.36", "192.0.2.37"])).toBe(3);
    expect(distinctHosts([])).toBe(0);
  });

  it("the meter with the station number answers; otherwise the converter answers 0B", () => {
    expect(serialRead(LINE, 2)).toEqual({ kind: "value", device: "PM-22" });
    expect(serialRead(LINE, 4)).toEqual({ kind: "exception", code: GATEWAY_TARGET_FAILED });
    const off = LINE.map((d) => (d.unitId === 2 ? { ...d, answers: false } : d));
    expect(serialRead(off, 2)).toEqual({ kind: "exception", code: 0x0b });
    expect(serialRead(off, 1)).toEqual({ kind: "value", device: "PM-21" });
    expect(() => serialRead(LINE, 256)).toThrow(RangeError);
  });

  it("a silent meter holds the shared link for (retries + 1) × timeout_s plus the backoff sleeps", () => {
    expect(backoffSeconds(0)).toBe(0);
    expect(backoffSeconds(2)).toBe(3); // 1 + 2
    expect(backoffSeconds(5)).toBe(17); // 1 + 2 + 4 + 5 + 5 (capped at 5)
    expect(holdSeconds(5, 2)).toBe(18);
    expect(holdSeconds(2.5, 0)).toBe(2.5);
    expect(() => holdSeconds(0, 2)).toThrow(RangeError);
    expect(() => holdSeconds(5, -1)).toThrow(RangeError);
  });

  it("reads after a silent meter wait for its hold; reads before it do not", () => {
    const off = LINE.map((d) => (d.unitId === 2 ? { ...d, answers: false } : d));
    expect(roundWaits(off, 5, 2).map((s) => s.waitedS)).toEqual([0, 0, 18]);
    expect(roundWaits(LINE, 5, 2).map((s) => s.waitedS)).toEqual([0, 0, 0]);
  });
});
