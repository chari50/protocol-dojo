/**
 * What fits in one Modbus register (unit 1-4). A register is a 16-bit word (Modbus
 * Application Protocol V1.1b3 §4.3), read here as a whole number 0–65535. A value with a
 * decimal point travels either as a whole number with a scale written in the device's
 * register list (235 with ×0.1 is 23.5), or as a 32-bit float that spans two registers.
 * Signed numbers are unit 4-6; the bits inside a float are unit 4-5.
 */
import { allOn } from "./bits";
import { encodeWords } from "./wordorder";

/** Bits in one register. */
export const REGISTER_BITS = 16;

/** The smallest and largest whole number one register holds: 0 and 65535. */
export function registerRange(): { min: number; max: number } {
  return { min: 0, max: allOn(REGISTER_BITS) };
}

/** Whether `raw` is a whole number one register can hold. */
export function fitsRegister(raw: number): boolean {
  const { min, max } = registerRange();
  return Number.isInteger(raw) && raw >= min && raw <= max;
}

/** Decimal places of a scale such as 0.1 (1) or 0.01 (2); 1 and 10 have none. */
function placesOf(scale: number): number {
  const s = String(scale);
  if (/e-/i.test(s)) return Number(s.split(/e-/i)[1]);
  const dot = s.indexOf(".");
  return dot < 0 ? 0 : s.length - dot - 1;
}

function checkScale(scale: number): number {
  if (!Number.isFinite(scale) || scale <= 0) throw new RangeError(`scale must be > 0: ${scale}`);
  return scale;
}

/**
 * The value a reader shows: the register's whole number times the scale of the register
 * list (235 × 0.1 → 23.5). Rounded to the scale's decimal places, so float printing never
 * shows 23.500000000000004.
 */
export function applyScale(raw: number, scale: number): number {
  if (!fitsRegister(raw)) throw new RangeError(`${raw} does not fit in one register (0–65535)`);
  const places = placesOf(checkScale(scale));
  return Number((raw * scale).toFixed(places));
}

/** The inverse: the whole number to put in the register for `value` at `scale` (23.5, 0.1 → 235). */
export function rawForScale(value: number, scale: number): number {
  const raw = Math.round(value / checkScale(scale));
  if (!fitsRegister(raw)) throw new RangeError(`${value} at ×${scale} does not fit in one register`);
  if (applyScale(raw, scale) !== value) throw new RangeError(`${value} is not a multiple of ${scale}`);
  return raw;
}

/** The two registers of `value` as a float32, upper word first (23.5 → [16828, 0]). */
export function float32Registers(value: number): [number, number] {
  return encodeWords(value, "ABCD");
}
