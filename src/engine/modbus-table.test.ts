import { describe, expect, it } from "vitest";
import {
  exceptionFunctionCode,
  formatDocAddress,
  hexByte,
  ILLEGAL_DATA_ADDRESS,
  MODBUS_TABLES,
  modbusRead,
  readDocAddress,
  readFunctionCode,
  tableOfFunctionCode,
} from "./index";

describe("Modbus tables and read function codes (V1.1b3 §4.3, §6.1–§6.4)", () => {
  it("maps each table to its read function and back", () => {
    expect(MODBUS_TABLES.map(readFunctionCode)).toEqual([1, 2, 3, 4]);
    for (const t of MODBUS_TABLES) expect(tableOfFunctionCode(readFunctionCode(t))).toBe(t);
    expect(readFunctionCode("input_register")).toBe(4);
    expect(readFunctionCode("holding_register")).toBe(3);
    expect(() => tableOfFunctionCode(5)).toThrow(RangeError);
  });

  it("forms the exception function code with the MSB set (§7)", () => {
    expect(exceptionFunctionCode(3)).toBe(0x83);
    expect(hexByte(exceptionFunctionCode(4))).toBe("0x84");
    expect(hexByte(exceptionFunctionCode(1))).toBe("0x81");
    expect(() => exceptionFunctionCode(0x80)).toThrow(RangeError);
  });
});

describe("modbusRead on a device with separate tables", () => {
  const device = {
    coil: { 1: 1 },
    discrete_input: { 3: 1 },
    input_register: { 5: 123 },
    holding_register: { 5: 260 },
  } as const;

  it("reads the item numbered X at PDU address X-1 of the table the function reads", () => {
    expect(modbusRead(device, 4, 4)).toEqual({
      kind: "value",
      table: "input_register",
      number: 5,
      value: 123,
    });
    expect(modbusRead(device, 2, 2)).toEqual({ kind: "value", table: "discrete_input", number: 3, value: 1 });
  });

  it("returns the other table's item when the same number exists there", () => {
    expect(modbusRead(device, 3, 4)).toEqual({
      kind: "value",
      table: "holding_register",
      number: 5,
      value: 260,
    });
  });

  it("returns exception 02 where the table has nothing", () => {
    expect(modbusRead(device, 1, 4)).toEqual({
      kind: "exception",
      functionCode: 0x81,
      code: ILLEGAL_DATA_ADDRESS,
    });
    expect(modbusRead(device, 4, 5)).toEqual({ kind: "exception", functionCode: 0x84, code: 2 });
    expect(() => modbusRead(device, 4, -1)).toThrow(RangeError);
    expect(() => modbusRead(device, 4, 65536)).toThrow(RangeError);
  });
});

describe("document numbers (V1.1b3 §4.4; the 5/6-digit forms are a convention)", () => {
  it("formats and reads the 5-digit, 6-digit and 0-based forms", () => {
    expect(formatDocAddress("holding_register", 0, "5digit")).toBe("40001");
    expect(formatDocAddress("holding_register", 107, "5digit")).toBe("40108");
    expect(formatDocAddress("input_register", 2, "6digit")).toBe("300003");
    expect(formatDocAddress("coil", 0, "5digit")).toBe("00001");
    expect(formatDocAddress("input_register", 3, "zero")).toBe("3");
    expect(formatDocAddress("holding_register", 65535, "6digit")).toBe("465536");
    expect(() => formatDocAddress("holding_register", 9999, "5digit")).toThrow(RangeError);

    expect(readDocAddress("40001", "5digit")).toMatchObject({
      table: "holding_register",
      number: 1,
      address: 0,
      functionCode: 3,
    });
    expect(readDocAddress("300003", "6digit")).toMatchObject({
      table: "input_register",
      number: 3,
      address: 2,
    });
    expect(readDocAddress("3", "zero", "input_register")).toMatchObject({
      number: 4,
      address: 3,
      functionCode: 4,
    });
  });

  it("round-trips every form", () => {
    for (const t of MODBUS_TABLES)
      for (const a of [0, 1, 99, 9998, 12345])
        for (const f of ["5digit", "6digit", "zero"] as const) {
          if (f === "5digit" && a + 1 > 9999) {
            expect(() => formatDocAddress(t, a, f)).toThrow(RangeError);
            continue;
          }
          const w = formatDocAddress(t, a, f);
          const r = readDocAddress(w, f, t);
          expect(r.address, `${t} ${a} ${f}`).toBe(a);
          expect(r.table).toBe(t);
        }
  });

  it("rejects what does not fit the form", () => {
    expect(() => readDocAddress("40001", "6digit")).toThrow(RangeError);
    expect(() => readDocAddress("3", "zero")).toThrow(RangeError);
    expect(() => readDocAddress("4x001", "5digit")).toThrow(RangeError);
    expect(() => readDocAddress("30003", "5digit", "holding_register")).toThrow(RangeError);
  });
});
