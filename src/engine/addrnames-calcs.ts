/**
 * Calculations of units 3-7 (uanames.ts) and 3-8 (snmpget.ts), registered in CALCS (calcs.ts)
 * so `computed:` and TEST_VECTORS are checked against the same functions the views use.
 */
import { UA_TREE, UPS1_AGENT } from "./addrnames-scenes";
import { getWord, instanceSuffix, parseOid } from "./snmpget";
import {
  indexAfterChange,
  nodeById,
  nodesByDisplayName,
  productAcceptsNodeId,
  type UaLocale,
} from "./uanames";

type CalcInput = Record<string, unknown>;

function strings(input: CalcInput, key: string): string[] {
  const v = input[key];
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) throw new TypeError(`${key} は文字の配列`);
  return v as string[];
}

function text(input: CalcInput, key: string): string {
  const v = input[key];
  if (typeof v !== "string") throw new TypeError(`${key} は文字で書いてください`);
  return v;
}

function int(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "number" || !Number.isInteger(v)) throw new TypeError(`${key} は整数で書いてください`);
  return v;
}

function locale(input: CalcInput): UaLocale {
  const v = input.locale ?? "ja";
  if (v !== "ja" && v !== "en") throw new TypeError("locale は ja か en");
  return v;
}

export const ADDRNAMES_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 3-7: the namespace index of the same URI after the server's table changed. */
  ua_ns_after: (input) =>
    indexAfterChange(strings(input, "before"), strings(input, "after"), int(input, "ns")),
  /** 3-7: whether the product's points.csv accepts this node_id ("yes" / "no"). */
  ua_node_id_accepted: (input) => (productAcceptsNodeId(text(input, "text")) ? "yes" : "no"),
  /** 3-7: nodes of the 触る server with this DisplayName. */
  ua_display_count: (input) => nodesByDisplayName(UA_TREE, text(input, "name"), locale(input)).length,
  /** 3-7: the Japanese DisplayName of the node a NodeId points at, or "none". */
  ua_resolve: (input) => nodeById(UA_TREE, text(input, "node_id"))?.displayName.ja ?? "none",
  /** 3-8: what UPS-1's agent answers to a Get: the value, noSuchObject or noSuchInstance. */
  snmp_get: (input) => getWord(UPS1_AGENT, parseOid(text(input, "oid"))),
  /** 3-8: the instance suffix a Get needs: ".0" for a scalar, ".<index>" for a table row. */
  snmp_suffix: (input) => {
    const kind = text(input, "kind");
    if (kind !== "scalar" && kind !== "column") throw new TypeError("kind は scalar か column");
    return instanceSuffix(kind, input.index === undefined ? undefined : int(input, "index"));
  },
};
