/**
 * SNMP Get against an agent (unit 3-8).
 *
 * - An object's instances: a scalar adds the sub-identifier 0 (sysUpTime → sysUpTime.0); a
 *   column of a table adds the row's INDEX value (RFC 2578 §7 and §7.7).
 * - Get (RFC 3416 §4.2.1): a name that exactly matches a variable returns its value. Else, a
 *   name that has no object of the agent as a prefix gets "noSuchObject"; otherwise
 *   "noSuchInstance". Either way the Response's error-status stays noError (SNMPv2c).
 */

export type Oid = readonly number[];

export interface AgentObject {
  /** The object's name in its definition, e.g. "upsBatteryTemperature". */
  name: string;
  /** The OBJECT IDENTIFIER assigned to the object (no instance part). */
  oid: Oid;
  kind: "scalar" | "column";
  /**
   * Values of the instances the agent holds. A scalar has one, at instance 0; a column has
   * one per row, keyed by the row's index.
   */
  values: Readonly<Record<number, number | string>>;
}

export type GetOutcome =
  | { kind: "value"; value: number | string }
  | { kind: "noSuchObject" }
  | { kind: "noSuchInstance" };

export const oidText = (oid: Oid): string => oid.join(".");

export function parseOid(text: string): number[] {
  if (!/^\d+(\.\d+)+$/.test(text)) throw new RangeError(`not a numeric OID: ${text}`);
  return text.split(".").map(Number);
}

/** The instance OID: a scalar adds 0, a column adds the row index (1 or more here). */
export function instanceOid(obj: Pick<AgentObject, "oid" | "kind">, index?: number): number[] {
  if (obj.kind === "scalar") {
    if (index !== undefined && index !== 0) throw new RangeError("a scalar has only instance 0");
    return [...obj.oid, 0];
  }
  if (index === undefined || !Number.isInteger(index) || index < 1)
    throw new RangeError(`a column needs a row index of 1 or more: ${index}`);
  return [...obj.oid, index];
}

const startsWith = (name: Oid, prefix: Oid) =>
  prefix.length <= name.length && prefix.every((a, i) => name[i] === a);

/** RFC 3416 §4.2.1 for one variable binding. */
export function snmpGet(agent: readonly AgentObject[], name: Oid): GetOutcome {
  for (const obj of agent) {
    if (name.length !== obj.oid.length + 1 || !startsWith(name, obj.oid)) continue;
    const v = obj.values[name[name.length - 1] as number];
    if (v !== undefined) return { kind: "value", value: v };
  }
  if (agent.some((obj) => startsWith(name, obj.oid))) return { kind: "noSuchInstance" };
  return { kind: "noSuchObject" };
}

/** The outcome as one word: the value, "noSuchObject" or "noSuchInstance". */
export function getWord(agent: readonly AgentObject[], name: Oid): string {
  const r = snmpGet(agent, name);
  return r.kind === "value" ? String(r.value) : r.kind;
}

/** The suffix a Get needs for one object: ".0" for a scalar, ".<index>" for a row. */
export function instanceSuffix(kind: AgentObject["kind"], index?: number): string {
  const oid = instanceOid({ oid: [1, 3], kind }, index);
  return `.${oid[oid.length - 1]}`;
}
