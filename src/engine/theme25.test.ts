import { describe, expect, it } from "vitest";
import {
  CALCS,
  clockAt,
  formatShift,
  instantOf,
  nextAsk,
  noticesCut,
  offsetOf,
  placeOnGraph,
  secondsToNextAsk,
  utcZ,
} from "./index";

describe("2-4 compare: finding a cut line", () => {
  it("polling finds it at the next read; COV only when it subscribes again; Trap never", () => {
    expect(nextAsk({ way: "poll", interval: 60, first: 0 }, 630)).toBe(660);
    expect(nextAsk({ way: "poll", interval: 60, first: 15 }, 10)).toBe(15);
    expect(nextAsk({ way: "poll", interval: 60, first: 0 }, 660)).toBe(660);
    expect(nextAsk({ way: "cov", renew: 3000 }, 600)).toBe(3000);
    expect(nextAsk({ way: "trap" }, 600)).toBeNull();
    expect(noticesCut({ way: "poll", interval: 60, cutAt: 630, cutS: 600 })).toBe(true);
    expect(noticesCut({ way: "cov", renew: 3000, cutAt: 600, cutS: 600 })).toBe(false);
    expect(noticesCut({ way: "cov", renew: 900, cutAt: 600, cutS: 600 })).toBe(true);
    expect(noticesCut({ way: "trap", cutAt: 600, cutS: 600 })).toBe(false);
    expect(secondsToNextAsk({ way: "trap", cutAt: 0, cutS: 60 })).toBeNull();
  });

  it("a request exactly when the line comes back is outside the cut", () => {
    expect(noticesCut({ way: "poll", interval: 600, cutAt: 0.5, cutS: 599.5 })).toBe(false);
  });

  it("rejects bad scenes", () => {
    expect(() => nextAsk({ way: "poll", interval: 0 }, 0)).toThrow(RangeError);
    expect(() => nextAsk({ way: "cov" }, 0)).toThrow(RangeError);
    expect(() => nextAsk({ way: "poll", interval: 60 }, -1)).toThrow(RangeError);
    expect(() => secondsToNextAsk({ way: "poll", interval: 60, cutAt: 0, cutS: 0 })).toThrow(RangeError);
    expect(() => CALCS.cut_noticed?.({ way: "push", cut_at: 0, cut_s: 1 })).toThrow(/way/);
  });
});

describe("5-3 timezone: the offset at the end of a time", () => {
  it("reads Z, +hh:mm and no offset", () => {
    expect(offsetOf("2026-11-30T13:05:00Z")).toBe(0);
    expect(offsetOf("2026-11-30T13:05:00+09:00")).toBe(540);
    expect(offsetOf("2026-11-30T18:50:00-04:00")).toBe(-240);
    expect(offsetOf("2026-11-30T13:05:00")).toBeNull();
    expect(offsetOf("2026-11-30T04:05:00.123456+00:00")).toBe(0);
    expect(() => offsetOf("yesterday")).toThrow(RangeError);
  });

  it("UTC = local time − offset (RFC 3339 §4.2)", () => {
    expect(utcZ(instantOf("2026-11-30T13:05:00+09:00"))).toBe("2026-11-30T04:05:00Z");
    expect(instantOf("2026-11-30T13:05:00+09:00")).toBe(instantOf("2026-11-30T04:05:00Z"));
    expect(instantOf("2026-11-30T04:05:00+00:00")).toBe(instantOf("2026-11-30T04:05:00Z"));
    expect(() => instantOf("2026-11-30T13:05:00")).toThrow(/offset/);
    expect(clockAt(instantOf("2026-11-30T13:05:00Z"), 540)).toBe("22:05");
  });

  it("places a written time on a Japan-time graph", () => {
    const read = instantOf("2026-11-30T13:05:00+09:00");
    expect(placeOnGraph("2026-11-30T13:05:00Z", read, 540)).toEqual({
      kind: "later",
      shiftS: 9 * 3600,
      clock: "22:05",
    });
    expect(placeOnGraph("2026-11-30T04:05:00+09:00", read, 540)).toMatchObject({
      kind: "earlier",
      clock: "04:05",
    });
    expect(placeOnGraph("2026-11-30T04:05:00Z", read, 540)).toMatchObject({ kind: "same", shiftS: 0 });
    expect(placeOnGraph("2026-11-30T13:05:00", read, 540)).toEqual({
      kind: "depends",
      asLocal: "13:05",
      asUtc: "22:05",
    });
  });

  it("says a shift in words", () => {
    expect(formatShift(9 * 3600)).toBe("9時間あと");
    expect(formatShift(-9 * 3600)).toBe("9時間前");
    expect(formatShift(0)).toBe("ずれなし");
    expect(formatShift(3600 + 90)).toBe("1時間1分30秒あと");
    expect(() => formatShift(0.5)).toThrow(RangeError);
  });
});
