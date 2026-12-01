import { describe, expect, it } from "vitest";
import {
  closestScale,
  decimalPlaces,
  doubleScaled,
  engineeringValue,
  matchesMeter,
  matchingScales,
  sameAsRaw,
  valueCandidates,
} from "./engvalue";
import { bitAsBool, stateCount, stateNumbers, stateText } from "./states";

describe("raw value → engineering value (4-1)", () => {
  it("is raw × scale + offset without float noise", () => {
    expect(engineeringValue(235, 0.1)).toBe(23.5);
    expect(engineeringValue(582, 0.1, -50)).toBe(8.2);
    expect(engineeringValue(455, 0.1, -50)).toBe(-4.5);
    expect(engineeringValue(6020, 0.01)).toBe(60.2);
    expect(engineeringValue(500, 0.1, -50)).toBe(0);
    expect(Object.is(engineeringValue(500, 0.1, -50), -0)).toBe(false);
    expect(engineeringValue(1250, 1)).toBe(1250);
    expect(() => engineeringValue(1, 0)).toThrow(RangeError);
    expect(() => engineeringValue(Number.NaN, 1)).toThrow(RangeError);
  });

  it("counts decimal places as written", () => {
    expect(decimalPlaces(0.1)).toBe(1);
    expect(decimalPlaces(0.01)).toBe(2);
    expect(decimalPlaces(235)).toBe(0);
    expect(decimalPlaces(-50)).toBe(0);
    expect(decimalPlaces(1e-7)).toBe(7);
  });

  it("knows when value and raw are the same number", () => {
    expect(sameAsRaw(1250, 1)).toBe(true);
    expect(sameAsRaw(235, 0.1)).toBe(false);
    expect(sameAsRaw(100, 1, -40)).toBe(false);
  });

  it("offers the right value and two usual mistakes, ascending", () => {
    expect(valueCandidates(582, 0.1, -50)).toEqual([8.2, 58.2, 582]);
    expect(valueCandidates(235, 0.1)).toEqual([2.35, 23.5, 235]);
    expect(valueCandidates(1250, 1)).toEqual([12.5, 125, 1250]);
    for (const [r, s, o] of [
      [235, 0.1, 0],
      [582, 0.1, -50],
      [3402, 1, 0],
      [6020, 0.01, 0],
    ] as const) {
      const c = valueCandidates(r, s, o);
      expect(c).toHaveLength(3);
      expect(new Set(c).size).toBe(3);
      expect(c).toContain(engineeringValue(r, s, o));
    }
  });
});

describe("finding the scale with a handheld meter (4-2)", () => {
  it("agrees within the meter's tolerance", () => {
    expect(matchesMeter(23.6, 23.4, 0.5)).toBe(true);
    expect(matchesMeter(236, 23.4, 0.5)).toBe(false);
    expect(matchesMeter(24, 23.5, 0.5)).toBe(true);
    expect(() => matchesMeter(1, 1, -1)).toThrow(RangeError);
  });

  it("finds the one scale that agrees", () => {
    expect(closestScale(236, 23.4)).toBe(0.1);
    expect(closestScale(15.5, 15.7)).toBe(1);
    expect(closestScale(4870, 48)).toBe(0.01);
    expect(matchingScales(236, 23.4, 0.5)).toEqual([0.1]);
    expect(matchingScales(7.2, 7.3, 0.5)).toEqual([1]);
  });

  it("applying the scale twice divides by ten again", () => {
    expect(doubleScaled(235, 0.1)).toBe(2.35);
    expect(engineeringValue(15.5, 0.1)).toBe(1.55);
  });
});

describe("state values (4-3)", () => {
  const run = { 0: "停止", 1: "運転" };
  const nc = { 0: "過負荷", 1: "正常" };
  it("reads a number with the device's table", () => {
    expect(stateText(run, 1)).toBe("運転");
    expect(stateText(nc, 1)).toBe("正常");
    expect(stateText(run, 2)).toBeNull();
    expect(() => stateText(run, 0.5)).toThrow(RangeError);
  });

  it("the same number means different states on different devices", () => {
    const a = { 1: "冷房", 2: "暖房", 3: "送風" };
    const b = { 1: "送風", 2: "冷房", 3: "暖房", 4: "除湿" };
    expect(stateText(a, 2)).not.toBe(stateText(b, 2));
    expect(stateCount(b)).toBe(4);
    expect(stateNumbers(a)).toEqual([1, 2, 3]);
  });

  it("a Modbus bit goes out as a bool", () => {
    expect(bitAsBool(1)).toBe(true);
    expect(bitAsBool(0)).toBe(false);
    expect(() => bitAsBool(2)).toThrow(RangeError);
  });
});
