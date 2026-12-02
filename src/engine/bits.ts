/**
 * Bits, bytes and hexadecimal (unit 1-3). A row of switches is read most significant bit
 * first, the way numbers are written: the leftmost switch of a byte is worth 128, the
 * rightmost 1. Bytes are written as two hex digits each, separated by a space, first byte
 * most significant ("00 FF" = 255).
 */

const MAX_BITS = 32;

function checkWidth(bits: number): number {
  if (!Number.isInteger(bits) || bits < 1 || bits > MAX_BITS)
    throw new RangeError(`bits must be 1–${MAX_BITS}: ${bits}`);
  return bits;
}

function checkValue(value: number, bits: number): number {
  if (!Number.isInteger(value) || value < 0 || value > allOn(bits))
    throw new RangeError(`${value} does not fit in ${bits} bits`);
  return value;
}

/** The value when every one of `bits` switches is on: 2^bits − 1 (8 bits → 255). */
export function allOn(bits: number): number {
  return 2 ** checkWidth(bits) - 1;
}

/** How many different values `bits` switches can make: 2^bits (8 bits → 256). */
export function bitPatterns(bits: number): number {
  return 2 ** checkWidth(bits);
}

/** How much one switch is worth, counted from the right starting at 0 (bit 7 → 128). */
export function bitWeight(position: number): number {
  checkWidth(position + 1);
  return 2 ** position;
}

/** Switches (most significant first, true = on) → the number they make. */
export function bitsToNumber(switches: readonly boolean[]): number {
  checkWidth(switches.length);
  return switches.reduce((n, on) => n * 2 + (on ? 1 : 0), 0);
}

/** The inverse: `value` as `bits` switches, most significant first. */
export function numberToBits(value: number, bits: number): boolean[] {
  checkValue(value, checkWidth(bits));
  return Array.from({ length: bits }, (_, i) => Math.floor(value / 2 ** (bits - 1 - i)) % 2 === 1);
}

/** Flip one switch (index from the left, as drawn) and return the new value. */
export function toggleBit(value: number, bits: number, index: number): number {
  const sw = numberToBits(value, bits);
  if (!Number.isInteger(index) || index < 0 || index >= bits) throw new RangeError(`no switch ${index}`);
  sw[index] = !sw[index];
  return bitsToNumber(sw);
}

/** `value` as `bytes` bytes of two hex digits each, e.g. (255, 2) → "00 FF". */
export function toHexBytes(value: number, bytes: number): string {
  checkValue(value, checkWidth(bytes * 8));
  const out: string[] = [];
  for (let i = bytes - 1; i >= 0; i--) {
    const b = Math.floor(value / 256 ** i) % 256;
    out.push(b.toString(16).toUpperCase().padStart(2, "0"));
  }
  return out.join(" ");
}

/** `value` in binary with `bits` digits, e.g. (5, 4) → "0101". The left digit is the heaviest. */
export function toBinary(value: number, bits: number): string {
  return numberToBits(value, bits)
    .map((on) => (on ? "1" : "0"))
    .join("");
}

/** A value 0–15 as one hex digit, e.g. 10 → "A", 15 → "F" (4 bits are one digit). */
export function toHexDigit(value: number): string {
  checkValue(value, checkWidth(4));
  return value.toString(16).toUpperCase();
}

/** Hex bytes as written ("00 FF", "FF", "01 00") → the number. First byte is most significant. */
export function hexBytesToNumber(hex: string): number {
  const parts = hex.trim().split(/\s+/);
  if (parts.length > MAX_BITS / 8 || !parts.every((p) => /^[0-9A-Fa-f]{2}$/.test(p)))
    throw new TypeError(`not hex bytes: "${hex}"`);
  return parts.reduce((n, p) => n * 256 + Number.parseInt(p, 16), 0);
}
