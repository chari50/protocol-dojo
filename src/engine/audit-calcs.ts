/**
 * Calculations of unit 8-7 (audit.ts), registered in CALCS (calcs.ts) so `computed:` and
 * TEST_VECTORS are checked against the same functions the view uses.
 */
import type { ModbusTable } from "./address";
import { type AuditItem, auditDoc, auditErrors, auditFunctionCode, auditSent } from "./audit";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}
function str(input: CalcInput, key: string): string {
  const v = input[key];
  if (typeof v !== "string" && typeof v !== "number") throw new TypeError(`${key} は文字で書いてください`);
  return String(v);
}

const TABLES: readonly ModbusTable[] = ["coil", "discrete_input", "input_register", "holding_register"];

/**
 * One setting as YAML writes it: [fc, "40031", 3], [table, "30012", holding_register],
 * [address, "40031", 31], [scale, 0.1, 1], [time, received], [write, 6], [secret, token, abc], [tls, false], [fine].
 */
function item(v: unknown): AuditItem {
  if (!Array.isArray(v)) throw new TypeError("設定は [種類, …] の並びです");
  const [k, a, b] = v as unknown[];
  if (k === "fc") return { kind: "fc", doc: String(a), fc: Number(b) };
  if (k === "table") {
    if (!TABLES.includes(b as ModbusTable)) throw new TypeError(`表 ${String(b)} はありません`);
    return { kind: "table", doc: String(a), table: b as ModbusTable };
  }
  if (k === "address") return { kind: "address", doc: String(a), address: Number(b) };
  if (k === "scale") return { kind: "scale", factor: Number(a), scale: Number(b) };
  if (k === "time") {
    if (a !== "gateway" && a !== "received") throw new TypeError("time は gateway か received");
    return { kind: "time", from: a };
  }
  if (k === "write") return { kind: "write", fc: Number(a) };
  if (k === "secret") return { kind: "secret", key: String(a), value: String(b ?? "") };
  if (k === "tls") {
    if (typeof a !== "boolean") throw new TypeError("tls は true か false");
    return { kind: "tls", verify: a };
  }
  if (k === "fine") return { kind: "fine" };
  throw new TypeError(`設定の種類 ${String(k)} はありません`);
}

export const AUDIT_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 8-7: how many settings disagree with the document or the rules. */
  audit_errors: (input) => {
    const s = input.settings;
    if (!Array.isArray(s)) throw new TypeError("settings は設定の並びです");
    return auditErrors(s.map((one) => (Array.isArray(one) && Array.isArray(one[0]) ? one : [one]).map(item)));
  },
  /** 8-7: the request address (zero-based address column) of a 5-digit document number. */
  audit_address: (input) => auditDoc(str(input, "doc")).address,
  /** 8-7: the read function code of a 5-digit document number's table. */
  audit_fc: (input) => auditFunctionCode(str(input, "doc")),
  /** 8-7: the value sent for a raw reading and the scale column. */
  audit_sent: (input) => auditSent(num(input, "raw"), num(input, "scale")),
};
