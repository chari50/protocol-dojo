/**
 * Unit 4-6: one 16-bit register read unsigned (uint16, 0–65535) or signed (int16,
 * −32768–32767). A signed register keeps a negative number n as 65536 + n, so its top bit
 * (bit 15) is 1; reading it unsigned gives that 65536 + n back.
 *
 * facility-point-gateway decodes uint16 / int16 with Python's struct (">H" / ">h",
 * modbus/decode.py) and reads a register point whose data_type is left empty as uint16
 * (PointConfig validator in config/models.py). scale/offset come after (value = raw × scale
 * + offset).
 */
import { applyScale } from "./scale";

export const REGISTER_SIZE = 0x10000;
export type IntType = "uint16" | "int16";

function checkRegister(r: number): number {
  if (!Number.isInteger(r) || r < 0 || r > 0xffff) throw new RangeError(`not a 16-bit register: ${r}`);
  return r;
}

/** The register read as int16: 65521 → −15, 235 → 235. */
export function asInt16(register: number): number {
  const r = checkRegister(register);
  return r >= 0x8000 ? r - REGISTER_SIZE : r;
}

/** The register read with the given type. */
export function readInt(register: number, type: IntType): number {
  return type === "int16" ? asInt16(register) : checkRegister(register);
}

/** The register a device keeps for an int16 value: −15 → 65521. */
export function int16Register(value: number): number {
  if (!Number.isInteger(value) || value < -0x8000 || value > 0x7fff)
    throw new RangeError(`${value} does not fit in int16 (−32768〜32767)`);
  return value < 0 ? value + REGISTER_SIZE : value;
}

/** Bit 15, the one that says "negative" when the register is read as int16. */
export function topBit(register: number): 0 | 1 {
  return (checkRegister(register) >> 15) as 0 | 1;
}

/** The reading after the scale (×0.1 etc.), rounded to the scale's places as scale.ts does. */
export function scaledInt(register: number, type: IntType, scale: number): number {
  const raw = readInt(register, type);
  if (raw >= 0) return applyScale(raw, scale);
  return -applyScale(-raw, scale);
}

/** The data_type facility-point-gateway uses when the points.csv cell is empty (register kinds). */
export const PRODUCT_DEFAULT_INT: IntType = "uint16";

/**
 * Two common misreadings of a register meant as int16, used as near-miss choices (both stay
 * inside −32768〜32767):
 * - top bit 1: as ones' complement (r − 65535, 65521 → −14) and as "the top bit is only the
 *   sign" (−(r − 32768), 65521 → −32753);
 * - top bit 0: just a minus put in front (235 → −235) and 32768 taken away (235 → −32533).
 */
export function int16Misreads(register: number): [number, number] {
  const r = checkRegister(register);
  if (topBit(r) === 1) return [r - 0xffff, -(r - 0x8000)];
  return [-r, r - 0x8000];
}
