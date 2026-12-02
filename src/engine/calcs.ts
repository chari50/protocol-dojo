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
import { ADDRNAMES_CALCS } from "./addrnames-calcs";
import { AUDIT_CALCS } from "./audit-calcs";
import { allOn, bitPatterns, hexBytesToNumber, toBinary, toHexBytes, toHexDigit } from "./bits";
import { ipv4Broadcast, ipv4HostCount, ipv4Network, ipv4Reaches } from "./broadcast";
import { DEEP_2_9_3_9_CALCS } from "./deep-2-9-3-9";
import { DEEP_7_7_8_8_CALCS } from "./deep-7-7-8-8-calcs";
import { type ConnectResult, DIAG_STAGE_LABELS, deviceRow, exceptionHex, failingStage } from "./diag";
import { busyWari } from "./incident";
import { LATE_DUP_CALCS } from "./late-dup-calcs";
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
import { NOTIFY_CALCS } from "./notify-calcs";
import { isoWithOffset } from "./payload";
import { isPointsCsvColumn, jsonV1Key, type PointRow, pointRowProblem } from "./pointrow";
import {
  FAULTS,
  type Fault,
  hiddenFailures,
  SEND_MODES,
  type SendMode,
  sendSeries,
  sentText,
} from "./quality";
import { READING_CALCS } from "./reading-calcs";
import { RETRY_RETAIN_CALCS } from "./retry-retain-calcs";
import { applyScale, float32Registers, rawForScale, registerRange } from "./scale";
import { exposesSecret, redact } from "./secret";
import { outboxBacklog, retryAfterWait, retryDelaySeconds, sendOutcome } from "./send";
import { distinctHosts, holdSeconds, type LineDevice, roundWaits, serialRead } from "./serial";
import { THEME4_CALCS } from "./theme4-calcs";
import { THEME7_CALCS } from "./theme7-calcs";
import { THEME7B_CALCS } from "./theme7b-calcs";
import { THEME8_CALCS } from "./theme8-calcs";
import { THEME23_CALCS } from "./theme23-calcs";
import { THEME25_CALCS } from "./theme25-calcs";
import { THEME57_CALCS } from "./theme57-calcs";
import { THEME246_CALCS } from "./theme246-calcs";
import { THEME568_CALCS } from "./theme568-calcs";
import { THEME656_CALCS } from "./theme656-calcs";
import { THEME6786_CALCS } from "./theme6786-calcs";
import { formatGap, threeTimes, threeTimesIso, tsGapSeconds } from "./timestamps";
import { UNITCOUNT_CALCS } from "./unitcount-calcs";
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
/** 3-4: `units` (station numbers in line order) and `off` (those that do not answer). */
function lineOf(input: CalcInput): LineDevice[] {
  const units = input.units;
  const off = input.off ?? [];
  if (!Array.isArray(units) || !units.every((u) => typeof u === "number"))
    throw new TypeError("units は数値の配列です");
  if (!Array.isArray(off)) throw new TypeError("off は数値の配列です");
  return units.map((u) => ({ name: `ユニットID ${u}`, unitId: u, answers: !off.includes(u) }));
}
function form(input: CalcInput): DocForm {
  const f = str(input, "form");
  if (!(DOC_FORMS as readonly string[]).includes(f))
    throw new TypeError(`form は ${DOC_FORMS.join("・")} のどれかです`);
  return f as DocForm;
}

export const CALCS: Readonly<Record<string, CalcFn>> = {
  ...READING_CALCS,
  // ---- 8-7 (audit.ts)
  ...AUDIT_CALCS,
  ...RETRY_RETAIN_CALCS,
  ...THEME4_CALCS,
  ...THEME7_CALCS,
  ...THEME25_CALCS,
  ...LATE_DUP_CALCS,
  ...THEME23_CALCS,
  ...THEME246_CALCS,
  ...ADDRNAMES_CALCS,
  ...DEEP_2_9_3_9_CALCS,
  ...DEEP_7_7_8_8_CALCS,
  ...UNITCOUNT_CALCS,
  ...NOTIFY_CALCS,
  ...THEME57_CALCS,
  ...THEME568_CALCS,
  ...THEME656_CALCS,
  ...THEME6786_CALCS,
  ...THEME7B_CALCS,
  ...THEME8_CALCS,
  diag_stage: (input) => {
    const connect = str(input, "connect");
    if (!["ok", "refused", "timeout"].includes(connect))
      throw new TypeError("connect は ok・refused・timeout のどれかです");
    if (typeof input.ping !== "boolean") throw new TypeError("ping は true か false で書いてください");
    const exception =
      input.exception === null || input.exception === undefined ? null : num(input, "exception");
    const stage = failingStage({
      ping: input.ping,
      connect: connect as ConnectResult,
      exception,
      silent: input.silent === true,
      points: num(input, "points"),
      failing: num(input, "failing"),
    });
    return stage ? DIAG_STAGE_LABELS[stage] : "値が来る";
  },
  device_row: (input) => deviceRow(num(input, "points"), num(input, "failing")),
  // ---- 3-1: a point list row → points.csv and json_v1 (pointrow.ts)
  json_v1_key: (input) => {
    const c = str(input, "column");
    if (!isPointsCsvColumn(c)) throw new TypeError(`column ${c} は points.csv の列ではありません`);
    const p = str(input, "protocol");
    if (p !== "bacnet" && p !== "modbus") throw new TypeError("protocol は bacnet か modbus です");
    return jsonV1Key(c, p) ?? "送らない";
  },
  point_row_check: (input) => {
    const row = input.row;
    if (!row || typeof row !== "object" || Array.isArray(row))
      throw new TypeError("row は列と値の組で書いてください");
    return pointRowProblem(row as PointRow) ?? "OK";
  },
  // ---- 3-4: meters behind one Modbus-TCP to serial converter (serial.ts)
  distinct_hosts: (input) => {
    const h = input.hosts;
    if (!Array.isArray(h) || !h.every((x) => typeof x === "string"))
      throw new TypeError("hosts は文字列の配列です");
    return distinctHosts(h as string[]);
  },
  serial_reply: (input) => {
    const r = serialRead(lineOf(input), num(input, "unit"));
    return r.kind === "value" ? r.device : `例外 ${exceptionHex(r.code)}`;
  },
  serial_hold: (input) => holdSeconds(num(input, "timeout_s"), num(input, "retries")),
  serial_wait: (input) => {
    const slot = roundWaits(lineOf(input), num(input, "timeout_s"), num(input, "retries"))[
      num(input, "index")
    ];
    if (!slot) throw new RangeError("index が線の機器の外です");
    return slot.waitedS;
  },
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
  dec_to_bin: (input) => toBinary(num(input, "value"), num(input, "bits")),
  dec_to_hexdigit: (input) => toHexDigit(num(input, "value")),
  dec_to_hex: (input) => toHexBytes(num(input, "value"), num(input, "bytes")),
  all_on: (input) => allOn(num(input, "bits")),
  bit_patterns: (input) => bitPatterns(num(input, "bits")),
  busy_wari: (input) => busyWari(num(input, "requests"), num(input, "interval"), num(input, "seconds")),
  sent_item: (input) => {
    const { values, from, fault, mode } = qualityInput(input);
    const i = num(input, "index");
    const item = sendSeries(values, from, fault, mode)[i];
    if (!item) throw new RangeError(`index ${i} は values の外です`);
    return sentText(item);
  },
  hidden_failures: (input) => {
    const { values, from, fault, mode } = qualityInput(input);
    return hiddenFailures(values, from, fault, mode);
  },
  ts_gap: (input) => formatGap(tsGapSeconds(str(input, "from"), str(input, "to"))),
  received_ts: (input) => {
    const at = Date.parse(str(input, "read_at"));
    if (Number.isNaN(at)) throw new TypeError("read_at は RFC 3339 の時刻で書いてください");
    const t = threeTimes(at, null, num(input, "outbox_min"), num(input, "send_s"));
    return threeTimesIso(t, num(input, "offset_min")).received_ts;
  },
  // ---- 6-1・6-2: sending over HTTPS and the outbox (send.ts)
  send_outcome: (input) => sendOutcome(num(input, "status")),
  retry_after_wait: (input) => retryAfterWait(num(input, "seconds")),
  retry_delay: (input) => retryDelaySeconds(num(input, "attempts")),
  outbox_kept: (input) =>
    outboxBacklog(
      num(input, "points"),
      num(input, "interval_s"),
      num(input, "outage_s"),
      input.retention_s === undefined ? undefined : num(input, "retention_s"),
    ).kept,
  outbox_dropped: (input) =>
    outboxBacklog(
      num(input, "points"),
      num(input, "interval_s"),
      num(input, "outage_s"),
      input.retention_s === undefined ? undefined : num(input, "retention_s"),
    ).dropped,
  // ---- 8-2: where a secret lives (secret.ts)
  exposes_secret: (input) => (exposesSecret(str(input, "key"), str(input, "value")) ? "送れる" : "送れない"),
  redact: (input) => {
    const s = input.secrets;
    if (!Array.isArray(s) || !s.every((x) => typeof x === "string"))
      throw new TypeError("secrets は文字列の配列です");
    return redact(str(input, "message"), s as string[]);
  },
};

function qualityInput(input: CalcInput): { values: number[]; from: number; fault: Fault; mode: SendMode } {
  const values = input.values;
  if (!Array.isArray(values) || !values.every((x) => typeof x === "number"))
    throw new TypeError("values は数値の配列で書いてください");
  const fault = str(input, "fault");
  const mode = str(input, "mode");
  if (!(FAULTS as readonly string[]).includes(fault))
    throw new TypeError(`fault は ${FAULTS.join("・")} のどれかです`);
  if (!(SEND_MODES as readonly string[]).includes(mode))
    throw new TypeError(`mode は ${SEND_MODES.join("・")} のどれかです`);
  return {
    values: values as number[],
    from: num(input, "fault_from"),
    fault: fault as Fault,
    mode: mode as SendMode,
  };
}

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
