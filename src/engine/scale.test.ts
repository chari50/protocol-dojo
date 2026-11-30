import { describe, expect, it } from "vitest";
import { ipv4Broadcast, ipv4HostCount, ipv4Network, ipv4Reaches } from "./broadcast";
import { applyScale, fitsRegister, float32Registers, rawForScale, registerRange } from "./scale";
import { combineWords } from "./wordorder";

describe("one register (1-4)", () => {
  it("holds the whole numbers 0–65535", () => {
    expect(registerRange()).toEqual({ min: 0, max: 65535 });
    expect(fitsRegister(0)).toBe(true);
    expect(fitsRegister(65535)).toBe(true);
    expect(fitsRegister(65536)).toBe(false);
    expect(fitsRegister(-1)).toBe(false);
    expect(fitsRegister(23.5)).toBe(false);
  });

  it("applies the scale of the register list without float noise", () => {
    expect(applyScale(235, 0.1)).toBe(23.5);
    expect(applyScale(65535, 0.1)).toBe(6553.5);
    expect(applyScale(235, 1)).toBe(235);
    expect(applyScale(456, 0.1)).toBe(45.6);
    expect(applyScale(182, 0.1)).toBe(18.2);
    expect(applyScale(1234, 0.01)).toBe(12.34);
    expect(() => applyScale(70000, 0.1)).toThrow(RangeError);
    expect(() => applyScale(1, 0)).toThrow(RangeError);
  });

  it("finds the whole number to put in for a value", () => {
    expect(rawForScale(23.5, 0.1)).toBe(235);
    expect(rawForScale(45.6, 0.1)).toBe(456);
    expect(() => rawForScale(23.55, 0.1)).toThrow(RangeError);
    expect(() => rawForScale(7000, 0.1)).toThrow(RangeError);
  });

  it("spreads a float32 over two registers; the first alone is not the value", () => {
    const [hi, lo] = float32Registers(23.5);
    expect([hi, lo]).toEqual([16828, 0]);
    expect(combineWords([hi, lo], "ABCD")).toBe(23.5);
    expect(hi).not.toBe(23.5);
  });
});

describe("broadcast reach (1-5)", () => {
  it("reaches the hosts of the same subnet only", () => {
    expect(ipv4Reaches("192.0.2.0/24", "192.0.2.200")).toBe(true);
    expect(ipv4Reaches("192.0.2.0/26", "192.0.2.200")).toBe(false);
    expect(ipv4Reaches("192.0.2.0/26", "192.0.2.40")).toBe(true);
    expect(ipv4Reaches("192.0.2.0/26", "192.0.2.0")).toBe(false);
    expect(ipv4Reaches("192.0.2.0/26", "192.0.2.63")).toBe(false);
    expect(ipv4Network("192.0.2.200/26")).toBe("192.0.2.192/26");
    expect(ipv4Broadcast("192.0.2.0/26")).toBe("192.0.2.63");
    expect(ipv4HostCount("192.0.2.0/26")).toBe(62);
  });
});
