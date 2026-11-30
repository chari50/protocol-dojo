import { describe, expect, it } from "vitest";
import {
  allOn,
  bitPatterns,
  bitsToNumber,
  bitWeight,
  hexBytesToNumber,
  numberToBits,
  toggleBit,
  toHexBytes,
} from "./bits";

describe("bits, bytes and hex", () => {
  it("weights the switches 128 … 1 from the left", () => {
    expect([7, 6, 5, 4, 3, 2, 1, 0].map(bitWeight)).toEqual([128, 64, 32, 16, 8, 4, 2, 1]);
    expect(bitsToNumber([false, false, false, false, false, false, false, true])).toBe(1);
    expect(bitsToNumber([true, false, false, false, false, false, false, false])).toBe(128);
    expect(bitsToNumber(Array(8).fill(true))).toBe(255);
  });

  it("round-trips values through switches", () => {
    for (const v of [0, 1, 15, 128, 255, 256, 4096, 65280, 65535]) {
      expect(bitsToNumber(numberToBits(v, 16))).toBe(v);
    }
    expect(numberToBits(5, 4)).toEqual([false, true, false, true]);
  });

  it("toggles one switch counted from the left", () => {
    expect(toggleBit(0, 16, 15)).toBe(1);
    expect(toggleBit(0, 16, 7)).toBe(256);
    expect(toggleBit(255, 16, 8)).toBe(127);
    expect(() => toggleBit(0, 16, 16)).toThrow(RangeError);
  });

  it("all on and the number of patterns", () => {
    expect(allOn(8)).toBe(255);
    expect(allOn(16)).toBe(65535);
    expect(bitPatterns(8)).toBe(256);
    expect(() => allOn(0)).toThrow(RangeError);
  });

  it("writes and reads hex bytes, first byte most significant", () => {
    expect(toHexBytes(255, 2)).toBe("00 FF");
    expect(toHexBytes(65280, 2)).toBe("FF 00");
    expect(toHexBytes(0, 1)).toBe("00");
    expect(hexBytesToNumber("00 FF")).toBe(255);
    expect(hexBytesToNumber("ff 00")).toBe(65280);
    expect(hexBytesToNumber("41 BC 00 00")).toBe(0x41bc0000);
    expect(() => toHexBytes(256, 1)).toThrow(RangeError);
    expect(() => hexBytesToNumber("0FF")).toThrow(TypeError);
    expect(() => hexBytesToNumber("GG")).toThrow(TypeError);
  });
});
