/**
 * Point addresses: how each protocol points at one value (units 1-7, 3-3, 3-7, 3-8).
 *
 * - Modbus: a register number. Documents usually write it 1-based with a table digit in
 *   front (40101 = holding register 101); the request carries the 0-based offset (100).
 * - BACnet: device instance + object type + object instance + property.
 * - OPC UA: a NodeId, namespace index plus identifier (ns=2;s=AHU-1.RA-T).
 * - SNMP: an OID; a scalar value adds the instance arc ".0".
 */

export type ModbusTable = "coil" | "discrete_input" | "input_register" | "holding_register";

export interface ModbusWireAddress {
  table: ModbusTable;
  /** 0-based address sent in the request PDU. */
  offset: number;
  /** Read function code for that table (01, 02, 04, 03). */
  functionCode: 1 | 2 | 3 | 4;
}

const TABLES: Record<string, { table: ModbusTable; functionCode: 1 | 2 | 3 | 4 }> = {
  "0": { table: "coil", functionCode: 1 },
  "1": { table: "discrete_input", functionCode: 2 },
  "3": { table: "input_register", functionCode: 4 },
  "4": { table: "holding_register", functionCode: 3 },
};

/**
 * Document address → what goes on the wire. Accepts the 5-digit form (40001–49999,
 * registers 1–9999) and the 6-digit form (400001–465536, registers 1–65536).
 */
export function modbusWireAddress(docAddress: number): ModbusWireAddress {
  if (!Number.isInteger(docAddress) || docAddress < 1)
    throw new RangeError(`not a Modbus document address: ${docAddress}`);
  const s = String(docAddress).padStart(5, "0");
  if (s.length !== 5 && s.length !== 6) throw new RangeError(`not a 5- or 6-digit address: ${docAddress}`);
  const t = TABLES[s[0] ?? ""];
  if (!t) throw new RangeError(`unknown Modbus table digit in ${docAddress}`);
  const register = Number(s.slice(1));
  const max = s.length === 5 ? 9999 : 65536;
  if (register < 1 || register > max) throw new RangeError(`register out of range in ${docAddress}`);
  return { ...t, offset: register - 1 };
}

/** The NodeId string form of OPC 10000-6 §5.3.1.10: ns=<index>;s=<string> or ;i=<number>. */
export function formatNodeId(namespaceIndex: number, identifier: string | number): string {
  if (!Number.isInteger(namespaceIndex) || namespaceIndex < 0 || namespaceIndex > 0xffff)
    throw new RangeError(`not a namespace index: ${namespaceIndex}`);
  const id =
    typeof identifier === "number"
      ? (() => {
          if (!Number.isInteger(identifier) || identifier < 0 || identifier > 0xffffffff)
            throw new RangeError(`not a numeric identifier: ${identifier}`);
          return `i=${identifier}`;
        })()
      : `s=${identifier}`;
  return namespaceIndex === 0 ? id : `ns=${namespaceIndex};${id}`;
}

/** Dotted OID; `scalar` adds the ".0" instance arc used for a single (non-table) value. */
export function formatOid(arcs: readonly number[], scalar = true): string {
  if (arcs.length < 2 || arcs.some((a) => !Number.isInteger(a) || a < 0))
    throw new RangeError(`not an OID: ${arcs.join(".")}`);
  return [...arcs, ...(scalar ? [0] : [])].join(".");
}

/** BACnet object types used in the course, with their enumeration numbers (ASHRAE 135 §21). */
export const BACNET_OBJECT_TYPES = {
  "analog-input": 0,
  "analog-output": 1,
  "analog-value": 2,
  device: 8,
} as const;
export type BacnetObjectType = keyof typeof BACNET_OBJECT_TYPES;

/** "analog-input,3" — the (type, instance) pair as written in point lists. */
export function formatBacnetObject(type: BacnetObjectType, instance: number): string {
  if (!Number.isInteger(instance) || instance < 0 || instance > 0x3fffff)
    throw new RangeError(`not a BACnet instance number: ${instance}`);
  return `${type},${instance}`;
}

/** The 32-bit BACnetObjectIdentifier: type in the top 10 bits, instance in the low 22. */
export function bacnetObjectIdentifier(type: BacnetObjectType, instance: number): number {
  formatBacnetObject(type, instance);
  return (BACNET_OBJECT_TYPES[type] * 0x400000 + instance) >>> 0;
}
