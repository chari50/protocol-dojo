/**
 * Word order: how two 16-bit registers are put together into one 32-bit float.
 *
 * The Modbus specification only fixes the byte order inside one register (big-endian,
 * high byte first). How a device lays two registers out for a 32-bit value is up to the
 * device, so a reader has to pick one of four orders. Bytes are named after where they
 * sit in the registers as read: A B = high/low byte of the first register, C D = high/low
 * byte of the second. The order string says which byte goes first in the float.
 */
export type WordOrder = "ABCD" | "CDAB" | "BADC" | "DCBA";

export const WORD_ORDERS: readonly WordOrder[] = ["ABCD", "CDAB", "BADC", "DCBA"];

export type Registers = readonly [number, number];
export type ByteName = "A" | "B" | "C" | "D";

function checkRegister(r: number): number {
  if (!Number.isInteger(r) || r < 0 || r > 0xffff) throw new RangeError(`not a 16-bit register: ${r}`);
  return r;
}

/** The four bytes of the two registers, by name. */
export function registerBytes(registers: Registers): Record<ByteName, number> {
  const r1 = checkRegister(registers[0]);
  const r2 = checkRegister(registers[1]);
  return { A: r1 >> 8, B: r1 & 0xff, C: r2 >> 8, D: r2 & 0xff };
}

/** The bytes in the order they are assembled (most significant first). */
export function orderedBytes(registers: Registers, order: WordOrder): [number, number, number, number] {
  const b = registerBytes(registers);
  const [p, q, r, s] = [...order] as ByteName[];
  return [b[p as ByteName], b[q as ByteName], b[r as ByteName], b[s as ByteName]];
}

/** Combine two registers into an IEEE 754 float32 using the given order. */
export function combineWords(registers: Registers, order: WordOrder): number {
  const dv = new DataView(new ArrayBuffer(4));
  orderedBytes(registers, order).forEach((v, i) => {
    dv.setUint8(i, v);
  });
  return dv.getFloat32(0, false);
}

/** The inverse: the two registers a device using `order` holds for `value` (as float32). */
export function encodeWords(value: number, order: WordOrder): [number, number] {
  const dv = new DataView(new ArrayBuffer(4));
  dv.setFloat32(0, value, false);
  const assembled = [0, 1, 2, 3].map((i) => dv.getUint8(i));
  const byName: Record<string, number> = {};
  [...order].forEach((name, i) => {
    byName[name] = assembled[i] ?? 0;
  });
  return [((byName.A ?? 0) << 8) | (byName.B ?? 0), ((byName.C ?? 0) << 8) | (byName.D ?? 0)];
}

/** The order a device uses, found from its registers and a value known to be right (or undefined). */
export function findOrder(registers: Registers, known: number, tolerance = 1): WordOrder | undefined {
  return WORD_ORDERS.find((o) => matchesReference(combineWords(registers, o), known, tolerance));
}

/** True if a decoded value is close to an independent measurement (e.g. a hand-held thermometer). */
export function matchesReference(value: number, reference: number, tolerance = 1): boolean {
  return Number.isFinite(value) && Math.abs(value - reference) <= tolerance;
}

/** Up to 3 significant digits; very small or large values in exponent form (as a controller LCD shows them). */
export function formatReading(v: number): string {
  if (Number.isNaN(v)) return "NaN";
  if (!Number.isFinite(v)) return v > 0 ? "INF" : "-INF";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a < 1e-3 || a >= 1e6) return v.toExponential(2);
  return String(Number(v.toPrecision(3)));
}

/** A register as 4 hex digits, e.g. 0x41bc -> "41BC". */
export function hex16(r: number): string {
  return checkRegister(r).toString(16).toUpperCase().padStart(4, "0");
}

/** A byte as 2 hex digits. */
export function hex8(b: number): string {
  return (b & 0xff).toString(16).toUpperCase().padStart(2, "0");
}
