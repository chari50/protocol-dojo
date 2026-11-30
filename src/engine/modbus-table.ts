/**
 * Modbus tables, read function codes and how documents write a register (units 3-2, 3-3).
 *
 * Modbus Application Protocol Specification V1.1b3:
 * - §4.3: four primary tables. Discretes Input and Coils are single bits, Input Registers
 *   and Holding Registers are 16-bit words. Input tables are Read-Only.
 * - §4.4: elements of a table are numbered from 1 to n; in the PDU each data item is
 *   addressed from 0 to 65535 ("a MODBUS data numbered X is addressed in the MODBUS PDU X-1").
 * - §6.1–§6.4: the read functions 01 Read Coils, 02 Read Discrete Inputs, 03 Read Holding
 *   Registers, 04 Read Input Registers.
 * - §7: an exception response sets the MSB of the function code (function code + 0x80);
 *   exception code 02 is ILLEGAL DATA ADDRESS.
 * The "40001" / "400001" ways of writing a register (a table digit in front of the
 * 1-based number) do not appear in V1.1b3: they are a convention of device documents.
 */
import type { ModbusTable } from "./address";

/** The four tables, in the order of the read function codes 01–04. */
export const MODBUS_TABLES = ["coil", "discrete_input", "holding_register", "input_register"] as const;

export type ReadFunctionCode = 1 | 2 | 3 | 4;

const READ_FC: Record<ModbusTable, ReadFunctionCode> = {
  coil: 1,
  discrete_input: 2,
  holding_register: 3,
  input_register: 4,
};

/** The digit documents put in front of the number for each table (0xxxx, 1xxxx, 3xxxx, 4xxxx). */
const TABLE_DIGIT: Record<ModbusTable, number> = {
  coil: 0,
  discrete_input: 1,
  input_register: 3,
  holding_register: 4,
};

/** The read function code of a table (§6.1–§6.4). */
export function readFunctionCode(table: ModbusTable): ReadFunctionCode {
  return READ_FC[table];
}

/** The table a read function code reads. */
export function tableOfFunctionCode(fc: number): ModbusTable {
  const t = MODBUS_TABLES.find((x) => READ_FC[x] === fc);
  if (!t) throw new RangeError(`not a read function code: ${fc}`);
  return t;
}

/** Whether a table holds 16-bit words (registers) rather than single bits. */
export const isRegisterTable = (t: ModbusTable): boolean =>
  t === "input_register" || t === "holding_register";

/** The function code of an exception response: the request's code with the MSB set (§7). */
export function exceptionFunctionCode(fc: number): number {
  if (!Number.isInteger(fc) || fc < 1 || fc > 0x7f) throw new RangeError(`not a function code: ${fc}`);
  return fc + 0x80;
}

/** "0x84": a byte as written in the spec's examples. */
export const hexByte = (n: number): string => `0x${n.toString(16).toUpperCase().padStart(2, "0")}`;

/** Exception code 02 ILLEGAL DATA ADDRESS (§7). */
export const ILLEGAL_DATA_ADDRESS = 2;

/** What a device holds: per table, 1-based number → raw value (a bit 0/1 or a 16-bit word). */
export type ModbusDeviceMap = Partial<Record<ModbusTable, Readonly<Record<number, number>>>>;

export type ModbusReply =
  | { kind: "value"; table: ModbusTable; number: number; value: number }
  | { kind: "exception"; functionCode: number; code: number };

/**
 * The reply of a device whose four tables are separate blocks (§4.3, Figure 6) to a read
 * of one item: the value at that address in the table the function code reads, or
 * exception 02 when the table has nothing there. `address` is the 0-based PDU address.
 */
export function modbusRead(device: ModbusDeviceMap, fc: number, address: number): ModbusReply {
  const table = tableOfFunctionCode(fc);
  if (!Number.isInteger(address) || address < 0 || address > 0xffff)
    throw new RangeError(`not a PDU address: ${address}`);
  const number = address + 1;
  const value = device[table]?.[number];
  if (value === undefined)
    return { kind: "exception", functionCode: exceptionFunctionCode(fc), code: ILLEGAL_DATA_ADDRESS };
  return { kind: "value", table, number, value };
}

/**
 * How a document writes a register:
 * - "5digit": table digit + 4-digit number from 1 (40001 = holding register 1),
 * - "6digit": table digit + 5-digit number from 1 (400001 = holding register 1),
 * - "zero": the 0-based address itself, with the table named in words.
 */
export const DOC_FORMS = ["5digit", "6digit", "zero"] as const;
export type DocForm = (typeof DOC_FORMS)[number];

export interface DocAddress {
  form: DocForm;
  /** The number as the document writes it. */
  written: string;
  table: ModbusTable;
  /** The number inside the table, from 1. */
  number: number;
  /** The 0-based address in the request PDU. */
  address: number;
  functionCode: ReadFunctionCode;
}

/** The document's way of writing the register at 0-based `address` of `table`. */
export function formatDocAddress(table: ModbusTable, address: number, form: DocForm): string {
  if (!Number.isInteger(address) || address < 0 || address > 0xffff)
    throw new RangeError(`not a PDU address: ${address}`);
  if (form === "zero") return String(address);
  const width = form === "5digit" ? 4 : 5;
  const number = address + 1;
  if (String(number).length > width) throw new RangeError(`${number} does not fit the ${form} form`);
  return `${TABLE_DIGIT[table]}${String(number).padStart(width, "0")}`;
}

/**
 * A document's number → the table, the number in the table and the PDU address. The 5- and
 * 6-digit forms carry the table in the first digit; the 0-based form needs it in `table`.
 */
export function readDocAddress(written: string, form: DocForm, table?: ModbusTable): DocAddress {
  if (!/^\d+$/.test(written)) throw new RangeError(`not a document number: ${written}`);
  if (form === "zero") {
    if (!table) throw new RangeError("a 0-based document number needs its table");
    const address = Number(written);
    if (address > 0xffff) throw new RangeError(`not a PDU address: ${written}`);
    return { form, written, table, number: address + 1, address, functionCode: readFunctionCode(table) };
  }
  const len = form === "5digit" ? 5 : 6;
  if (written.length !== len) throw new RangeError(`${written} is not in the ${form} form`);
  const t = MODBUS_TABLES.find((x) => String(TABLE_DIGIT[x]) === written[0]);
  if (!t) throw new RangeError(`unknown Modbus table digit in ${written}`);
  const number = Number(written.slice(1));
  if (number < 1 || number > 0x10000) throw new RangeError(`number out of range in ${written}`);
  if (table && table !== t) throw new RangeError(`${written} is not a ${table} number`);
  return { form, written, table: t, number, address: number - 1, functionCode: readFunctionCode(t) };
}
