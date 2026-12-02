import type { AgentObject } from "./snmpget";
import type { UaNode } from "./uanames";

/**
 * The made-up devices of units 3-7 and 3-8, shared by the views and by CALCS so `computed:`
 * and the test vectors use the same data.
 *
 * - 3-7: the OPC UA server opc.tcp://192.0.2.30:4840 (1-7's data: AHU-1 還気温度 is
 *   ns=2;s=AHU-1.RA-T there). AHU-4 is this unit's own and uses numeric identifiers.
 * - 3-8: UPS-1 at 192.0.2.40 (1-7's data: the battery temperature 1.3.6.1.2.1.33.1.2.7.0).
 *   Object identifiers are those of RFC 3418 (system group) and RFC 1628 (UPS).
 */

// ---------------------------------------------------------------- 3-7

export const UA_ENDPOINT = "opc.tcp://192.0.2.30:4840";
export const UA_NS0 = "http://opcfoundation.org/UA/";
export const UA_SERVER_URI = "urn:dojo:opcua-server";
export const UA_BLDG_URI = "urn:dojo:bldg-a";

/** The namespace table before the update: AHU-1 and AHU-4 live in index 2. */
export const UA_TABLE_BEFORE: readonly string[] = [UA_NS0, UA_SERVER_URI, UA_BLDG_URI];

const point = (nodeId: string, browse: string, ja: string, en: string): UaNode => ({
  nodeId,
  browseName: `2:${browse}`,
  displayName: { ja, en },
});

export const UA_TREE: UaNode = {
  nodeId: "i=85",
  browseName: "0:Objects",
  displayName: { ja: "Objects", en: "Objects" },
  children: [
    {
      nodeId: "ns=2;s=AHU-1",
      browseName: "2:AHU-1",
      displayName: { ja: "空調機 AHU-1", en: "Air handling unit AHU-1" },
      children: [
        point("ns=2;s=AHU-1.RA-T", "RA-T", "還気温度", "Return air temperature"),
        point("ns=2;s=AHU-1.SA-T", "SA-T", "給気温度", "Supply air temperature"),
      ],
    },
    {
      nodeId: "ns=2;i=5100",
      browseName: "2:AHU-4",
      displayName: { ja: "空調機 AHU-4", en: "Air handling unit AHU-4" },
      children: [
        point("ns=2;i=5101", "RA-T", "還気温度", "Return air temperature"),
        point("ns=2;i=5102", "SA-T", "給気温度", "Supply air temperature"),
      ],
    },
  ],
};

// ---------------------------------------------------------------- 3-8

export const UPS_IP = "192.0.2.40";

const MIB2 = [1, 3, 6, 1, 2, 1] as const;
const SYSTEM = [...MIB2, 1];
const UPS_BATTERY = [...MIB2, 33, 1, 2];
const UPS_OUTPUT = [...MIB2, 33, 1, 4];
const UPS_OUTPUT_ENTRY = [...UPS_OUTPUT, 4, 1];

/** Branches (no value of their own) shown in the 触る tree. */
export const UPS_BATTERY_BRANCH: readonly number[] = UPS_BATTERY;
export const UPS_OUTPUT_BRANCH: readonly number[] = UPS_OUTPUT;

/** What UPS-1's agent holds. */
export const UPS1_AGENT: readonly AgentObject[] = [
  { name: "sysDescr", oid: [...SYSTEM, 1], kind: "scalar", values: { 0: "UPS-1" } },
  { name: "sysUpTime", oid: [...SYSTEM, 3], kind: "scalar", values: { 0: 8640000 } },
  { name: "sysName", oid: [...SYSTEM, 5], kind: "scalar", values: { 0: "UPS-1" } },
  { name: "upsBatteryStatus", oid: [...UPS_BATTERY, 1], kind: "scalar", values: { 0: 2 } },
  { name: "upsEstimatedMinutesRemaining", oid: [...UPS_BATTERY, 3], kind: "scalar", values: { 0: 42 } },
  { name: "upsBatteryTemperature", oid: [...UPS_BATTERY, 7], kind: "scalar", values: { 0: 24 } },
  { name: "upsOutputSource", oid: [...UPS_OUTPUT, 1], kind: "scalar", values: { 0: 3 } },
  { name: "upsOutputNumLines", oid: [...UPS_OUTPUT, 3], kind: "scalar", values: { 0: 3 } },
  {
    name: "upsOutputVoltage",
    oid: [...UPS_OUTPUT_ENTRY, 2],
    kind: "column",
    values: { 1: 202, 2: 201, 3: 203 },
  },
  {
    name: "upsOutputPower",
    oid: [...UPS_OUTPUT_ENTRY, 4],
    kind: "column",
    values: { 1: 3100, 2: 2900, 3: 3300 },
  },
];

export function upsObject(name: string): AgentObject {
  const o = UPS1_AGENT.find((x) => x.name === name);
  if (!o) throw new RangeError(`UPS-1 has no ${name}`);
  return o;
}
