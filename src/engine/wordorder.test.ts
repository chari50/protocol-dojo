import { describe, expect, it } from "vitest";
import {
  combineWords,
  encodeWords,
  findOrder,
  formatReading,
  orderedBytes,
  type Registers,
  TEST_VECTORS,
  WORD_ORDERS,
  type WordOrder,
} from "./index";

describe("word order vectors", () => {
  const vectors = TEST_VECTORS.filter((v) => v.calc === "wordorder");
  it("has vectors", () => expect(vectors.length).toBeGreaterThanOrEqual(2));
  for (const v of vectors) {
    it(v.id, () => {
      const input = v.input as { registers: Registers; order: WordOrder };
      const got = combineWords(input.registers, input.order);
      const want = Number(v.expected);
      if (v.tolerance) expect(Math.abs(got - want) / Math.abs(want)).toBeLessThanOrEqual(v.tolerance);
      else expect(got).toBe(want);
    });
  }
});

describe("word order", () => {
  it("names bytes A B C D after the registers as read", () => {
    expect(orderedBytes([0x41bc, 0x0000], "ABCD")).toEqual([0x41, 0xbc, 0x00, 0x00]);
    expect(orderedBytes([0x41bc, 0x0000], "CDAB")).toEqual([0x00, 0x00, 0x41, 0xbc]);
    expect(orderedBytes([0x1234, 0x5678], "BADC")).toEqual([0x34, 0x12, 0x78, 0x56]);
    expect(orderedBytes([0x1234, 0x5678], "DCBA")).toEqual([0x78, 0x56, 0x34, 0x12]);
  });

  it("encode is the inverse of combine for every order", () => {
    for (const o of WORD_ORDERS) {
      for (const value of [23.5, 21.8, -3.25, 18.6]) {
        const regs = encodeWords(value, o);
        expect(combineWords(regs, o)).toBe(Math.fround(value));
      }
    }
    expect(encodeWords(23.5, "ABCD")).toEqual([0x41bc, 0x0000]);
    expect(encodeWords(21.8, "CDAB")).toEqual([0x6666, 0x41ae]);
  });

  it("finds the order that matches a known value", () => {
    expect(findOrder([0x41bc, 0x0000], 23.4)).toBe("ABCD");
    expect(findOrder([0x6666, 0x41ae], 21.6)).toBe("CDAB");
    expect(findOrder([0x41bc, 0x0000], 80)).toBeUndefined();
  });

  it("rejects values that are not 16-bit registers", () => {
    expect(() => combineWords([0x10000, 0], "ABCD")).toThrow(RangeError);
    expect(() => combineWords([1.5, 0], "ABCD")).toThrow(RangeError);
  });

  it("formats readings like a controller LCD", () => {
    expect(formatReading(23.5)).toBe("23.5");
    expect(formatReading(Math.fround(21.8))).toBe("21.8");
    expect(formatReading(2.358105055765802e-41)).toBe("2.36e-41");
    expect(formatReading(-0.01177978515625)).toBe("-0.0118");
    expect(formatReading(0)).toBe("0");
    expect(formatReading(Number.NaN)).toBe("NaN");
  });
});
