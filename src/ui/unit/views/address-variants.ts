import {
  type BacnetObjectType,
  formatBacnetObject,
  formatNodeId,
  formatOid,
  modbusWireAddress,
} from "../../../engine";

/**
 * Versions of 1-7 (差し替え版). Only the inputs are written here; every address string and
 * the Modbus wire offset come from src/engine/address.ts. The unit compares Modbus and
 * BACnet only (COMPARED); OPC UA and SNMP stay in the data for 3-7 and 3-8.
 * SNMP is rarely used for air handlers, so its card points at the UPS of the same
 * building (UPS-MIB, RFC 1628) instead of the AHU.
 */
export interface AddressVariantInput {
  id: string;
  holdout?: boolean;
  /** What the point is, in words: "還気温度". */
  point: string;
  pointId: string;
  modbus: { ip: string; unitId: number; docAddress: number };
  bacnet: { device: number; type: BacnetObjectType; instance: number };
  opcua: { endpoint: string; ns: number; id: string | number };
  snmp: { ip: string; what: string; arcs: readonly number[] };
}

const UPS_BATTERY_TEMPERATURE = [1, 3, 6, 1, 2, 1, 33, 1, 2, 7] as const;

export const ADDRESS_VARIANT_INPUTS: readonly AddressVariantInput[] = [
  {
    id: "1-2-a",
    point: "還気温度",
    pointId: "AHU-1.RA-T",
    modbus: { ip: "192.0.2.21", unitId: 1, docAddress: 40101 },
    bacnet: { device: 1201, type: "analog-input", instance: 3 },
    opcua: { endpoint: "opc.tcp://192.0.2.30:4840", ns: 2, id: "AHU-1.RA-T" },
    snmp: { ip: "192.0.2.40", what: "UPS-1 の電池温度", arcs: UPS_BATTERY_TEMPERATURE },
  },
  {
    id: "1-2-b",
    point: "給気温度",
    pointId: "AHU-1.SA-T",
    modbus: { ip: "192.0.2.21", unitId: 1, docAddress: 40103 },
    bacnet: { device: 1201, type: "analog-input", instance: 4 },
    opcua: { endpoint: "opc.tcp://192.0.2.30:4840", ns: 2, id: "AHU-1.SA-T" },
    snmp: { ip: "192.0.2.40", what: "UPS-1 の電池温度", arcs: UPS_BATTERY_TEMPERATURE },
  },
  {
    id: "1-2-c",
    point: "還気温度",
    pointId: "AHU-1.RA-T",
    modbus: { ip: "192.0.2.22", unitId: 3, docAddress: 400201 },
    bacnet: { device: 1301, type: "analog-input", instance: 12 },
    opcua: { endpoint: "opc.tcp://192.0.2.31:4840", ns: 4, id: 6012 },
    snmp: { ip: "192.0.2.41", what: "UPS-2 の電池温度", arcs: UPS_BATTERY_TEMPERATURE },
  },
  {
    id: "1-2-h",
    holdout: true,
    point: "還気湿度",
    pointId: "AHU-1.RA-RH",
    modbus: { ip: "192.0.2.21", unitId: 1, docAddress: 40011 },
    bacnet: { device: 1201, type: "analog-value", instance: 5 },
    opcua: { endpoint: "opc.tcp://192.0.2.30:4840", ns: 3, id: "AHU-1.RA-RH" },
    snmp: { ip: "192.0.2.40", what: "UPS-1 の電池温度", arcs: UPS_BATTERY_TEMPERATURE },
  },
];

export const PROTOCOLS = ["modbus", "bacnet", "opcua", "snmp"] as const;
export type ProtocolKey = (typeof PROTOCOLS)[number];

/** The protocols 1-7 compares (the knob steps through these only). */
export const COMPARED = ["modbus", "bacnet"] as const satisfies readonly ProtocolKey[];
export type ComparedKey = (typeof COMPARED)[number];

export interface PointAddress {
  key: ProtocolKey;
  name: string;
  /** Which device (or server) to ask. */
  device: string;
  /** Which value inside it: the "address" of the point. */
  place: string;
  /** The address alone, as short as possible (LCD / recap). */
  short: string;
  /** What the address is called in that protocol. */
  calls: string;
  /** One line: how this differs from Modbus. */
  diff: string;
}

export interface AddressVariant extends AddressVariantInput {
  /** 0-based offset sent on the wire for modbus.docAddress. */
  wire: number;
  object: string;
  nodeId: string;
  oid: string;
  addresses: Record<ProtocolKey, PointAddress>;
}

export function buildAddressVariant(v: AddressVariantInput): AddressVariant {
  const wire = modbusWireAddress(v.modbus.docAddress).offset;
  const object = formatBacnetObject(v.bacnet.type, v.bacnet.instance);
  const nodeId = formatNodeId(v.opcua.ns, v.opcua.id);
  const oid = formatOid(v.snmp.arcs);
  const doc = v.modbus.docAddress;
  return {
    ...v,
    wire,
    object,
    nodeId,
    oid,
    addresses: {
      modbus: {
        key: "modbus",
        name: "Modbus",
        device: `${v.modbus.ip} のユニットID ${v.modbus.unitId}`,
        place: `保持レジスタ ${doc}（通信では ${wire}）`,
        short: String(doc),
        calls: "番地",
        diff: `機器は IP アドレスとユニットID で指します。仕様書の ${doc} と、通信で送る ${wire} は同じ場所です。`,
      },
      bacnet: {
        key: "bacnet",
        name: "BACnet",
        device: `デバイスインスタンス ${v.bacnet.device}`,
        place: `${object} の present-value`,
        short: `${v.bacnet.device} / ${object}`,
        calls: "デバイスインスタンスとオブジェクト",
        diff: "Modbus は IP アドレスとユニットID で機器を、番号1つで値を指します。BACnet はデバイスインスタンスで機器を、種別・番号・プロパティの組で値を指します。",
      },
      opcua: {
        key: "opcua",
        name: "OPC UA",
        device: `サーバー ${v.opcua.endpoint}`,
        place: nodeId,
        short: nodeId,
        calls: "NodeId",
        diff: "名前のように見えますが、名前空間の番号と識別子の組（NodeId）で指します。",
      },
      snmp: {
        key: "snmp",
        name: "SNMP",
        device: `${v.snmp.what}（${v.snmp.ip}）`,
        place: oid,
        short: oid,
        calls: "OID",
        diff: "数字を点でつないだ番号（OID）で指します。末尾の .0 は、値が1つだけという印です。",
      },
    },
  };
}

export const ADDRESS_VARIANTS: readonly AddressVariant[] = ADDRESS_VARIANT_INPUTS.map(buildAddressVariant);

export function nextProtocol(current: ComparedKey, dir: 1 | -1): ComparedKey {
  const i = COMPARED.indexOf(current);
  const n = COMPARED.length;
  return COMPARED[(i + dir + n) % n] as ComparedKey;
}

/** A protocol the knob can show (older logs may hold opcua or snmp: they are ignored). */
export const isProtocol = (v: unknown): v is ComparedKey =>
  typeof v === "string" && (COMPARED as readonly string[]).includes(v);
