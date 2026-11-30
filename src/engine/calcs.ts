/**
 * Registry of calculations, keyed by calc name. The content checker
 * (`npm run check:content`, src/content/checks.ts) uses it to recompute every
 * entry of a unit's `computed:` frontmatter list, and calcs.test.ts replays
 * every TEST_VECTORS entry whose `calc` is registered here.
 *
 * Convention for adding a calculation (e.g. #3 adds wordorder.ts):
 *   1. Write the pure function in its own file (src/engine/<name>.ts).
 *   2. Add one entry to CALCS below: `<name>: (input) => <name>(...input...)`.
 *      The key is the same string used as `calc` in TEST_VECTORS and in a
 *      unit's `computed:` list. The adapter takes the plain YAML/JSON input
 *      object and returns the number or string the learner is shown.
 * A calc that is not registered here is reported as "not checked" (a warning),
 * never as a failure.
 */

import {
  BACNET_OBJECT_TYPES,
  type BacnetObjectType,
  formatBacnetObject,
  formatNodeId,
  formatOid,
  modbusWireAddress,
} from "./address";
import { allOn, bitPatterns, hexBytesToNumber, toHexBytes } from "./bits";
import { ipv4Broadcast, ipv4HostCount, ipv4Network, ipv4Reaches } from "./broadcast";
import {
  DOC_FORMS,
  type DocForm,
  exceptionFunctionCode,
  formatDocAddress,
  hexByte,
  MODBUS_TABLES,
  readDocAddress,
  readFunctionCode,
} from "./modbus-table";
import { isoWithOffset } from "./payload";
import { READING_CALCS } from "./reading-calcs";
import { applyScale, float32Registers, rawForScale, registerRange } from "./scale";
import { combineWords, type Registers, WORD_ORDERS, type WordOrder } from "./wordorder";

export type CalcInput = Record<string, unknown>;
export type CalcFn = (input: CalcInput) => number | string;

// Adapters read the YAML/JSON input defensively and throw a readable error otherwise.
function num(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}
function str(input: CalcInput, key: string): string {
  const v = input[key];
  if (typeof v !== "string" || v === "") throw new TypeError(`${key} は文字列で書いてください`);
  return v;
}

function table(input: CalcInput) {
  const t = str(input, "table");
  if (!(MODBUS_TABLES as readonly string[]).includes(t))
    throw new TypeError(`table は ${MODBUS_TABLES.join("・")} のどれかです`);
  return t as (typeof MODBUS_TABLES)[number];
}
function form(input: CalcInput): DocForm {
  const f = str(input, "form");
  if (!(DOC_FORMS as readonly string[]).includes(f))
    throw new TypeError(`form は ${DOC_FORMS.join("・")} のどれかです`);
  return f as DocForm;
}

export const CALCS: Readonly<Record<string, CalcFn>> = {
  ...READING_CALCS,
  wordorder: (input) => {
    const r = input.registers;
    const o = input.order;
    if (!Array.isArray(r) || r.length !== 2 || !r.every((x) => typeof x === "number"))
      throw new TypeError("registers は数値2つの配列で書いてください");
    if (typeof o !== "string" || !(WORD_ORDERS as readonly string[]).includes(o))
      throw new TypeError(`order は ${WORD_ORDERS.join("・")} のどれかです`);
    return combineWords(r as unknown as Registers, o as WordOrder);
  },
  modbus_wire: (input) => modbusWireAddress(num(input, "address")).offset,
  modbus_fc: (input) => modbusWireAddress(num(input, "address")).functionCode,
  modbus_table_fc: (input) => readFunctionCode(table(input)),
  modbus_doc: (input) => formatDocAddress(table(input), num(input, "address"), form(input)),
  modbus_doc_wire: (input) => {
    const f = form(input);
    return readDocAddress(str(input, "written"), f, f === "zero" ? table(input) : undefined).address;
  },
  modbus_number: (input) => readDocAddress(String(num(input, "address")), "zero", "holding_register").number,
  modbus_exception: (input) => hexByte(exceptionFunctionCode(num(input, "fc"))),
  nodeid: (input) => {
    const id = input.id;
    if (typeof id !== "string" && typeof id !== "number") throw new TypeError("id は文字列か数値です");
    return formatNodeId(num(input, "ns"), id);
  },
  oid: (input) => {
    const arcs = input.arcs;
    if (!Array.isArray(arcs) || !arcs.every((a) => typeof a === "number"))
      throw new TypeError("arcs は数値の配列で書いてください");
    return formatOid(arcs as number[], input.scalar !== false);
  },
  bacnet_object: (input) => {
    const t = str(input, "type");
    if (!Object.hasOwn(BACNET_OBJECT_TYPES, t)) throw new TypeError(`type ${t} は未対応です`);
    return formatBacnetObject(t as BacnetObjectType, num(input, "instance"));
  },
  broadcast: (input) => ipv4Broadcast(str(input, "network")),
  hosts: (input) => ipv4HostCount(str(input, "network")),
  network: (input) => ipv4Network(str(input, "network")),
  reaches: (input) => (ipv4Reaches(str(input, "network"), str(input, "ip")) ? "受け取る" : "受け取らない"),
  register_max: () => registerRange().max,
  scale: (input) => applyScale(num(input, "raw"), num(input, "scale")),
  scale_raw: (input) => rawForScale(num(input, "value"), num(input, "scale")),
  float32_first: (input) => float32Registers(num(input, "value"))[0],
  iso_ts: (input) => isoWithOffset(num(input, "epoch_ms"), num(input, "offset_min")),
  hex_to_dec: (input) => hexBytesToNumber(str(input, "hex")),
  dec_to_hex: (input) => toHexBytes(num(input, "value"), num(input, "bytes")),
  all_on: (input) => allOn(num(input, "bits")),
  bit_patterns: (input) => bitPatterns(num(input, "bits")),
};

/** Default relative tolerance when none is given (absorbs float printing only). */
export const DEFAULT_TOLERANCE = 1e-9;

/** Whether a computed value agrees with the stated one. Numbers: relative error ≤ tolerance. */
export function valuesAgree(
  actual: number | string,
  expected: number | string,
  tolerance = DEFAULT_TOLERANCE,
): boolean {
  if (typeof actual === "number" && typeof expected === "number") {
    if (Number.isNaN(actual) || Number.isNaN(expected)) return Number.isNaN(actual) && Number.isNaN(expected);
    if (actual === expected) return true;
    if (!Number.isFinite(actual) || !Number.isFinite(expected)) return false;
    const scale = Math.max(Math.abs(actual), Math.abs(expected));
    return Math.abs(actual - expected) <= tolerance * scale;
  }
  return String(actual) === String(expected);
}
