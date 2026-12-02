/**
 * Unit 4-5: what is inside a float32, and what the four byte orders do to the same two
 * registers. Builds on wordorder.ts (4-4).
 *
 * binary32: 1 sign bit, 8 exponent bits, 23 fraction bits. With the exponent bits between
 * 1 and 254 the value is (−1)^sign × 1.fraction × 2^(exponent − 127). With all exponent bits
 * 0 it is (−1)^sign × fraction × 2^−149 (so very close to 0); all 1 is infinity or NaN.
 *
 * facility-point-gateway reads the four orders with two settings of points.csv
 * (modbus/decode.py): byte_order swaps the two bytes inside each register, then word_order
 * reverses the registers. ABCD is the default (big, big).
 */
import { combineWords, orderedBytes, type Registers, type WordOrder } from "./wordorder";

export type Float32Kind = "normal" | "tiny" | "zero" | "infinity" | "nan";

export interface Float32Parts {
  /** The 32 bits as an unsigned number. */
  bits: number;
  sign: 0 | 1;
  /** The 8 exponent bits as a number (0–255). */
  exponent: number;
  /** The 23 fraction bits as a number. */
  fraction: number;
  kind: Float32Kind;
  value: number;
}

/** The parts of the float32 whose bytes are `bytes` (most significant first). */
export function float32Parts(bytes: readonly [number, number, number, number]): Float32Parts {
  for (const b of bytes)
    if (!Number.isInteger(b) || b < 0 || b > 0xff) throw new RangeError(`not a byte: ${b}`);
  const dv = new DataView(new ArrayBuffer(4));
  bytes.forEach((b, i) => {
    dv.setUint8(i, b);
  });
  const bits = dv.getUint32(0, false);
  const sign = (bits >>> 31) as 0 | 1;
  const exponent = (bits >>> 23) & 0xff;
  const fraction = bits & 0x7fffff;
  const value = dv.getFloat32(0, false);
  let kind: Float32Kind = "normal";
  if (exponent === 0) kind = fraction === 0 ? "zero" : "tiny";
  else if (exponent === 0xff) kind = fraction === 0 ? "infinity" : "nan";
  return { bits, sign, exponent, fraction, kind, value };
}

/** The parts after putting the two registers together in `order`. */
export function orderParts(registers: Registers, order: WordOrder): Float32Parts {
  return float32Parts(orderedBytes(registers, order));
}

/** The power of two a normal float32 is multiplied by: exponent − 127. */
export const FLOAT32_BIAS = 127;
export function powerOfTwo(p: Float32Parts): number {
  if (p.kind !== "normal") throw new RangeError("指数の8ビットが 1〜254 のときだけです");
  return p.exponent - FLOAT32_BIAS;
}

/** 1.fraction of a normal float32 (23.5 → 1.46875). */
export function significand(p: Float32Parts): number {
  if (p.kind !== "normal") throw new RangeError("指数の8ビットが 1〜254 のときだけです");
  return 1 + p.fraction / 2 ** 23;
}

/** When the exponent bits are all 0: the value is fraction × 2^−149. */
export const TINY_POWER = -149;

/** facility-point-gateway's points.csv settings for each order (modbus/decode.py). */
export const PRODUCT_ORDER_SETTINGS: Readonly<Record<WordOrder, { word_order: string; byte_order: string }>> =
  {
    ABCD: { word_order: "big", byte_order: "big" },
    CDAB: { word_order: "little", byte_order: "big" },
    BADC: { word_order: "big", byte_order: "little" },
    DCBA: { word_order: "little", byte_order: "little" },
  };

/** The order facility-point-gateway reads with these two settings (the inverse of the table). */
export function productOrder(wordOrder: "big" | "little", byteOrder: "big" | "little"): WordOrder {
  const hit = (Object.keys(PRODUCT_ORDER_SETTINGS) as WordOrder[]).find(
    (o) =>
      PRODUCT_ORDER_SETTINGS[o].word_order === wordOrder &&
      PRODUCT_ORDER_SETTINGS[o].byte_order === byteOrder,
  );
  return hit as WordOrder;
}

/** Size class of a read value, for the 予想: much smaller than 0.001, much larger than a million, or neither. */
export type SizeClass = "tiny" | "huge" | "other";
export function sizeClass(v: number): SizeClass {
  if (!Number.isFinite(v)) return "huge";
  const a = Math.abs(v);
  if (a !== 0 && a < 1e-3) return "tiny";
  if (a >= 1e6) return "huge";
  return "other";
}

/** The value a device holding `value` in ABCD shows when its two registers are read the other way round (CDAB). */
export function swappedReading(value: number): number {
  const dv = new DataView(new ArrayBuffer(4));
  dv.setFloat32(0, value, false);
  const r: Registers = [dv.getUint16(0, false), dv.getUint16(2, false)];
  return combineWords(r, "CDAB");
}
