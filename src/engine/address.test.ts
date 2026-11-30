import { describe, expect, it } from "vitest";
import {
  bacnetObjectIdentifier,
  formatBacnetObject,
  formatNodeId,
  formatOid,
  ipv4Broadcast,
  ipv4HostCount,
  ipv4Network,
  isoWithOffset,
  localClock,
  missingFields,
  modbusWireAddress,
  payloadJson,
  productItemJson,
} from "./index";

describe("Modbus document address → wire", () => {
  it("maps the table digit to the read function and subtracts 1", () => {
    expect(modbusWireAddress(40001)).toEqual({ table: "holding_register", offset: 0, functionCode: 3 });
    expect(modbusWireAddress(40101)).toEqual({ table: "holding_register", offset: 100, functionCode: 3 });
    expect(modbusWireAddress(30005)).toEqual({ table: "input_register", offset: 4, functionCode: 4 });
    expect(modbusWireAddress(10001).functionCode).toBe(2);
    expect(modbusWireAddress(1).table).toBe("coil");
    expect(modbusWireAddress(400201).offset).toBe(200);
    expect(modbusWireAddress(465536).offset).toBe(65535);
  });
  it("rejects what is not a document address", () => {
    for (const bad of [0, 40000, 20001, 1.5, 4000000, 400000, 465537]) {
      expect(() => modbusWireAddress(bad)).toThrow(RangeError);
    }
  });
});

describe("NodeId / OID / BACnet object", () => {
  it("formats NodeIds", () => {
    expect(formatNodeId(2, "AHU-1.RA-T")).toBe("ns=2;s=AHU-1.RA-T");
    expect(formatNodeId(4, 6012)).toBe("ns=4;i=6012");
    expect(formatNodeId(0, 2258)).toBe("i=2258");
    expect(() => formatNodeId(-1, 1)).toThrow(RangeError);
    expect(() => formatNodeId(1, 1.5)).toThrow(RangeError);
  });
  it("formats OIDs with the scalar .0", () => {
    expect(formatOid([1, 3, 6, 1, 2, 1, 1, 3])).toBe("1.3.6.1.2.1.1.3.0");
    expect(formatOid([1, 3, 6, 1, 2, 1, 2, 2], false)).toBe("1.3.6.1.2.1.2.2");
    expect(() => formatOid([1])).toThrow(RangeError);
  });
  it("formats BACnet objects and their 32-bit identifier", () => {
    expect(formatBacnetObject("analog-input", 3)).toBe("analog-input,3");
    expect(bacnetObjectIdentifier("analog-input", 3)).toBe(3);
    expect(bacnetObjectIdentifier("analog-value", 5)).toBe(0x00800005);
    expect(bacnetObjectIdentifier("device", 1201)).toBe(0x020004b1);
    expect(() => formatBacnetObject("analog-input", 0x400000)).toThrow(RangeError);
  });
});

describe("broadcast scope", () => {
  it("computes broadcast address and host count", () => {
    expect(ipv4Broadcast("192.0.2.0/24")).toBe("192.0.2.255");
    expect(ipv4Broadcast("198.51.100.0/25")).toBe("198.51.100.127");
    expect(ipv4Broadcast("203.0.113.0/26")).toBe("203.0.113.63");
    expect(ipv4Broadcast("192.0.2.77/24")).toBe("192.0.2.255");
    expect(ipv4Network("192.0.2.77/24")).toBe("192.0.2.0/24");
    expect(ipv4HostCount("192.0.2.0/24")).toBe(254);
    expect(ipv4HostCount("198.51.100.0/25")).toBe(126);
    expect(() => ipv4Broadcast("192.0.2.0")).toThrow(RangeError);
    expect(() => ipv4Broadcast("192.0.2.256/24")).toThrow(RangeError);
    expect(() => ipv4Broadcast("192.0.2.0/31")).toThrow(RangeError);
  });
});

describe("payload", () => {
  const t = Date.UTC(2026, 10, 30, 4, 5, 0);
  it("writes RFC 3339 times with the offset", () => {
    expect(isoWithOffset(t, 540)).toBe("2026-11-30T13:05:00+09:00");
    expect(isoWithOffset(t, 0)).toBe("2026-11-30T04:05:00+00:00");
    expect(isoWithOffset(t, -300)).toBe("2026-11-29T23:05:00-05:00");
    expect(isoWithOffset(t + 999, 330)).toBe("2026-11-30T09:35:00+05:30");
    expect(localClock(t, 540)).toBe("13:05");
    expect(() => isoWithOffset(t, 15 * 60)).toThrow(RangeError);
  });
  it("prints only the chosen fields, in fixed order", () => {
    const p = { point_id: "AHU-1.RA-T", value: 23.5, unit: "degC", gateway_ts: isoWithOffset(t, 540) };
    expect(JSON.parse(payloadJson(p))).toEqual(p);
    expect(Object.keys(JSON.parse(payloadJson(p, ["gateway_ts", "value"])))).toEqual(["value", "gateway_ts"]);
    expect(missingFields(["value", "unit"])).toEqual(["point_id", "gateway_ts"]);
  });
  it("shows the same values in the product's json_v1 field names", () => {
    const p = { point_id: "AHU-1.RA-T", value: 23.5, unit: "degC", gateway_ts: isoWithOffset(t, 540) };
    expect(JSON.parse(productItemJson(p))).toEqual({
      tag_name: "AHU-1.RA-T",
      timestamp: "2026-11-30T13:05:00+09:00",
      value: 23.5,
      unit: "degC",
      quality: "good",
    });
  });
});
