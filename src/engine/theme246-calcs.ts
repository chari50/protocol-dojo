/**
 * Calculations of units 2-6, 4-5 and 4-6, registered in CALCS (calcs.ts) so `computed:` and
 * TEST_VECTORS are checked against the same functions the views use (L-270).
 */
import { float32Parts, orderParts, productOrder, sizeClass, swappedReading } from "./float32";
import {
  attemptsFor,
  type FailKind,
  giveUpSeconds,
  PRODUCT_RETRIES,
  PRODUCT_TIMEOUT_S,
  type ReadCase,
  readQuality,
  requestsSent,
  sentValue,
} from "./readfail";
import { asInt16, type IntType, int16Misreads, int16Register, scaledInt } from "./signed";
import { WORD_ORDERS, type WordOrder } from "./wordorder";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string, fallback?: number): number {
  const v = input[key];
  if (v === undefined && fallback !== undefined) return fallback;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}
function str(input: CalcInput, key: string): string {
  const v = input[key];
  if (typeof v !== "string" || v === "") throw new TypeError(`${key} は文字列で書いてください`);
  return v;
}

const KINDS: readonly FailKind[] = ["ok", "refused", "silent", "exception"];
function readCase(input: CalcInput): ReadCase {
  const kind = str(input, "kind");
  if (!(KINDS as readonly string[]).includes(kind))
    throw new TypeError(`kind は ${KINDS.join("・")} のどれかです`);
  return kind === "exception" ? { kind, code: num(input, "code") } : { kind: kind as FailKind };
}
function registers(input: CalcInput): [number, number] {
  const r = input.registers;
  if (!Array.isArray(r) || r.length !== 2 || !r.every((x) => typeof x === "number"))
    throw new TypeError("registers は [数, 数] で書いてください");
  return [r[0] as number, r[1] as number];
}
function order(input: CalcInput): WordOrder {
  const o = str(input, "order");
  if (!(WORD_ORDERS as readonly string[]).includes(o))
    throw new TypeError(`order は ${WORD_ORDERS.join("・")} のどれかです`);
  return o as WordOrder;
}
function bigLittle(input: CalcInput, key: string): "big" | "little" {
  const v = str(input, key);
  if (v !== "big" && v !== "little") throw new TypeError(`${key} は big か little です`);
  return v;
}
function intType(input: CalcInput): IntType {
  const t = str(input, "type");
  if (t !== "uint16" && t !== "int16") throw new TypeError("type は uint16 か int16 です");
  return t;
}

export const THEME246_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  // ---- 2-6: failed reads (readfail.ts)
  fail_attempts: (input) => attemptsFor(readCase(input), num(input, "retries", PRODUCT_RETRIES)),
  fail_requests: (input) => requestsSent(readCase(input), num(input, "retries", PRODUCT_RETRIES)),
  fail_give_up_s: (input) =>
    giveUpSeconds(
      readCase(input),
      num(input, "timeout", PRODUCT_TIMEOUT_S),
      num(input, "retries", PRODUCT_RETRIES),
      num(input, "reply", 0),
    ),
  fail_quality: (input) => readQuality(readCase(input)),
  fail_value: (input) => String(sentValue(readCase(input), num(input, "reading"))),
  // ---- 4-5: inside a float32 (float32.ts)
  float_parts: (input) => {
    const p = orderParts(registers(input), order(input));
    return `${p.sign}・${p.exponent}・${p.fraction}`;
  },
  float_kind: (input) => orderParts(registers(input), order(input)).kind,
  float_bytes_kind: (input) => {
    const b = input.bytes;
    if (!Array.isArray(b) || b.length !== 4) throw new TypeError("bytes は4つの数で書いてください");
    return float32Parts(b as [number, number, number, number]).kind;
  },
  float_swapped: (input) => swappedReading(num(input, "value")),
  float_swapped_size: (input) => sizeClass(swappedReading(num(input, "value"))),
  product_order: (input) => productOrder(bigLittle(input, "word_order"), bigLittle(input, "byte_order")),
  // ---- 4-6: signed and unsigned (signed.ts)
  int16: (input) => asInt16(num(input, "register")),
  int16_register: (input) => int16Register(num(input, "value")),
  int16_misread_1: (input) => int16Misreads(num(input, "register"))[0],
  int16_misread_2: (input) => int16Misreads(num(input, "register"))[1],
  int_scaled: (input) => scaledInt(num(input, "register"), intType(input), num(input, "scale", 1)),
};
