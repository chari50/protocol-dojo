import { describe, expect, it } from "vitest";
import { CALCS, cov, covNotify, getsPerHour, polling, readsPerHour, readTimes, stateAt, trap } from "./index";
import { mulberry32 } from "./rng";

const pollIn = (seed: number, interval: number) => ({
  signal: { seed, duration: 600, base: 23.5, wobble: 0.1, peak: { start: 200, length: 20, rise: 2.5 } },
  interval,
  firstRead: 7,
});
const covIn = (seed: number, increment: number) => ({
  signal: { seed, duration: 600, tick: 10, base: 22, jump: { at: 520, delta: 1.2 } },
  increment,
  lifetime: 480,
});
const trapIn = (seed: number, getInterval: number) => ({
  initial: "通常",
  events: [
    { t: 90, state: "電池運転" },
    { t: 305, state: "電池残り少ない" },
    { t: 480, state: "通常" },
  ],
  duration: 600,
  loss: { seed, rate: 0.3 },
  getInterval,
});

describe("same input and seed, same result", () => {
  it("polling", () => {
    expect(polling(pollIn(11, 60))).toEqual(polling(pollIn(11, 60)));
    expect(polling(pollIn(11, 60)).truth).not.toEqual(polling(pollIn(12, 60)).truth);
  });
  it("cov", () => {
    expect(cov(covIn(5, 0.2))).toEqual(cov(covIn(5, 0.2)));
    expect(cov(covIn(5, 0.2)).truth).not.toEqual(cov(covIn(6, 0.2)).truth);
  });
  it("trap", () => {
    expect(trap(trapIn(1, 60))).toEqual(trap(trapIn(1, 60)));
    const lost = (seed: number) => trap(trapIn(seed, 0)).sent.map((s) => s.lost);
    expect(lost(1)).toEqual([false, true, false]);
    expect(lost(2)).toEqual([false, false, true]);
  });
  it("mulberry32 is in [0, 1)", () => {
    const r = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const x = r();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe("polling", () => {
  it("misses a peak shorter than the interval, and reads cost more when the interval is short", () => {
    expect(polling(pollIn(11, 60)).peakSeen).toBe(false);
    expect(polling(pollIn(11, 10)).peakSeen).toBe(true);
    // An interval no longer than the peak always lands in it.
    for (const seed of [1, 2, 3])
      for (const iv of [5, 10, 20]) expect(polling(pollIn(seed, iv)).peakSeen).toBe(true);
    expect(readsPerHour(300, 10)).toBe(6 * readsPerHour(300, 60));
  });
  it("stays within the wobble when no read hits the peak", () => {
    const r = polling(pollIn(11, 60));
    expect(r.maxSeen).toBeLessThanOrEqual(23.6);
    expect(r.truePeak).toBeGreaterThanOrEqual(25.9);
  });
  it("read times start at firstRead mod interval", () => {
    expect(readTimes(100, 30, 7)).toEqual([7, 37, 67, 97]);
    expect(readTimes(100, 30, 40)).toEqual([10, 40, 70, 100]);
    expect(() => readTimes(100, 0, 0)).toThrow(RangeError);
  });
});

describe("cov", () => {
  it("never lets the gap reach the increment while subscribed", () => {
    for (const inc of [0.1, 0.2, 0.5]) {
      const r = cov(covIn(5, inc));
      expect(r.gapWhileSubscribed).toBeLessThan(inc);
      expect(r.notifications[0]?.t).toBe(0);
    }
  });
  it("sends fewer notifications for a wider increment", () => {
    const n = (inc: number) => cov(covIn(5, inc)).notifications.length;
    expect(n(0.1)).toBeGreaterThan(n(0.2));
    expect(n(0.2)).toBeGreaterThanOrEqual(n(0.5));
  });
  it("stops silently when the lifetime runs out, whatever the increment", () => {
    for (const inc of [0.1, 0.2, 0.5]) {
      const r = cov(covIn(5, inc));
      expect(r.expiredAt).toBe(480);
      expect(r.notifications.every((x) => x.t < 480)).toBe(true);
      expect(r.gapAfterExpiry).toBeGreaterThanOrEqual(1);
    }
  });
  it("rejects an increment that is not a multiple of 0.1", () => {
    expect(() => covNotify([{ t: 0, v: 1 }], 0.25, 0)).toThrow(RangeError);
    expect(() => covNotify([{ t: 0, v: 1 }], 0, 0)).toThrow(RangeError);
  });
});

describe("trap", () => {
  it("cannot notice a lost trap without GET", () => {
    const r = trap(trapIn(1, 0));
    expect(r.lostCount).toBe(1);
    expect(r.gets).toEqual([]);
    expect(r.notices[0]).toEqual({ index: 1, sentAt: 305, noticedAt: null, delay: null });
  });
  it("a periodic GET reads the real state and reveals the lost trap", () => {
    const r = trap(trapIn(1, 60));
    expect(r.notices[0]).toEqual({ index: 1, sentAt: 305, noticedAt: 360, delay: 55 });
    expect(r.gets.find((g) => g.t === 360)?.state).toBe("電池残り少ない");
    expect(getsPerHour(60)).toBe(60);
    expect(getsPerHour(0)).toBe(0);
  });
  it("stateAt follows the events", () => {
    const i = trapIn(1, 0);
    expect(stateAt(i, 0)).toBe("通常");
    expect(stateAt(i, 90)).toBe("電池運転");
    expect(stateAt(i, 500)).toBe("通常");
  });
});

describe("reading calcs", () => {
  it("reject malformed input with a message", () => {
    const fn = CALCS["polling-reads-per-hour"];
    expect(() => fn?.({ points: "300", interval: 60 })).toThrow(/points/);
    expect(() => CALCS["cov-notifications"]?.({ truth: [{ t: 0 }], increment: 0.1, lifetime: 0 })).toThrow(
      /v/,
    );
    expect(() => CALCS["trap-notice-delay"]?.({ initial: "通常", events: "x" })).toThrow(/events/);
  });
});
