import { describe, expect, it } from "vitest";
import {
  asInt16,
  attemptsFor,
  attemptTimeline,
  float32Parts,
  giveUpSeconds,
  holdSeconds,
  int16Register,
  isRetried,
  isSent,
  orderParts,
  PRODUCT_ORDER_SETTINGS,
  powerOfTwo,
  productOrder,
  readInt,
  readQuality,
  requestsSent,
  scaledInt,
  sentValue,
  significand,
  sizeClass,
  swappedReading,
  topBit,
  WORD_ORDERS,
} from "./index";

describe("failed reads (2-6)", () => {
  it("retries everything but exceptions 01–03, as modbus/client.py does", () => {
    expect(isRetried({ kind: "silent" })).toBe(true);
    expect(isRetried({ kind: "refused" })).toBe(true);
    for (const code of [1, 2, 3]) expect(isRetried({ kind: "exception", code })).toBe(false);
    for (const code of [4, 6, 10, 11]) expect(isRetried({ kind: "exception", code })).toBe(true);
    expect(isRetried({ kind: "ok" })).toBe(false);
    expect(() => isRetried({ kind: "exception" })).toThrow(RangeError);
    expect(() => isRetried({ kind: "silent", code: 2 })).toThrow(RangeError);
  });

  it("counts attempts and requests; a refused connection sends none", () => {
    expect(attemptsFor({ kind: "silent" })).toBe(3);
    expect(attemptsFor({ kind: "silent" }, 0)).toBe(1);
    expect(requestsSent({ kind: "refused" })).toBe(0);
    expect(requestsSent({ kind: "exception", code: 2 })).toBe(1);
  });

  it("times the attempts with the 1 s and 2 s backoff sleeps", () => {
    expect(attemptTimeline({ kind: "silent" }).map((a) => a.at)).toEqual([0, 6, 13]);
    expect(giveUpSeconds({ kind: "silent" })).toBe(holdSeconds(5, 2));
    expect(attemptTimeline({ kind: "refused" }).map((a) => a.at)).toEqual([0, 1, 3]);
    expect(giveUpSeconds({ kind: "exception", code: 4 }, 5, 2, 0.05)).toBe(3.15);
    expect(giveUpSeconds({ kind: "exception", code: 2 }, 5, 2, 0.05)).toBe(0.05);
  });

  it("sends comm_error with no value (never 0), unless send_comm_error_quality is false", () => {
    expect(readQuality({ kind: "refused" })).toBe("comm_error");
    expect(sentValue({ kind: "silent" }, 0)).toBeNull();
    expect(sentValue({ kind: "ok" }, 0)).toBe(0);
    expect(isSent({ kind: "silent" })).toBe(true);
    expect(isSent({ kind: "silent" }, false)).toBe(false);
    expect(isSent({ kind: "ok" }, false)).toBe(true);
  });
});

describe("inside a float32 (4-5)", () => {
  it("splits 23.5 into sign 0, exponent 131 (2^4) and 1.46875", () => {
    const p = float32Parts([0x41, 0xbc, 0, 0]);
    expect([p.sign, p.exponent, p.kind]).toEqual([0, 131, "normal"]);
    expect(powerOfTwo(p)).toBe(4);
    expect(significand(p)).toBe(1.46875);
    expect(2 ** powerOfTwo(p) * significand(p)).toBe(23.5);
  });

  it("reads exponent 0 as fraction × 2^-149", () => {
    const p = orderParts([0x0000, 0x41bc], "ABCD");
    expect(p.kind).toBe("tiny");
    expect(p.fraction * 2 ** -149).toBe(p.value);
    expect(() => powerOfTwo(p)).toThrow(RangeError);
    expect(float32Parts([0x7f, 0x80, 0, 0]).kind).toBe("infinity");
  });

  it("maps the four orders to the product's two settings and back", () => {
    for (const o of WORD_ORDERS) {
      const s = PRODUCT_ORDER_SETTINGS[o];
      expect(productOrder(s.word_order as "big", s.byte_order as "big")).toBe(o);
    }
  });

  it("classes the swapped readings of the 予想", () => {
    expect(sizeClass(swappedReading(23.5))).toBe("tiny");
    expect(sizeClass(swappedReading(-12.3))).toBe("huge");
    expect(sizeClass(swappedReading(18.7))).toBe("tiny");
    expect(sizeClass(23.4)).toBe("other");
    expect(sizeClass(0)).toBe("other");
    expect(sizeClass(Number.NaN)).toBe("huge");
  });
});

describe("signed and unsigned (4-6)", () => {
  it("reads the top bit as minus only for int16", () => {
    expect(asInt16(65521)).toBe(-15);
    expect(asInt16(0x7fff)).toBe(32767);
    expect(asInt16(0x8000)).toBe(-32768);
    expect(readInt(65521, "uint16")).toBe(65521);
    expect(topBit(65521)).toBe(1);
    expect(topBit(235)).toBe(0);
    expect(() => asInt16(65536)).toThrow(RangeError);
  });

  it("round-trips int16 values and applies the scale", () => {
    for (const v of [-32768, -200, -15, -1, 0, 235, 32767]) expect(asInt16(int16Register(v))).toBe(v);
    expect(() => int16Register(32768)).toThrow(RangeError);
    expect(scaledInt(65521, "int16", 0.1)).toBe(-1.5);
    expect(scaledInt(65521, "uint16", 0.1)).toBe(6552.1);
    expect(scaledInt(65436, "int16", 0.1)).toBe(-10);
  });
});
