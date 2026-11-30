/**
 * Fixed test vectors checked against real protocol libraries by hand
 * (and, where possible, in CI). Calculations must reproduce these exactly.
 * Add vectors here as calculations are added; never edit an existing one.
 */
export interface TestVector {
  id: string;
  calc: string;
  input: Record<string, unknown>;
  expected: number | string;
  /** Allowed relative error for floats. */
  tolerance?: number;
  note: string;
}

export const TEST_VECTORS: readonly TestVector[] = [
  {
    id: "wordorder-abcd-23.5",
    calc: "wordorder",
    input: { registers: [0x41bc, 0x0000], order: "ABCD" },
    expected: 23.5,
    note: "0x41BC0000 は IEEE 754 float32 で 23.5",
  },
  {
    id: "wordorder-cdab-23.5",
    calc: "wordorder",
    input: { registers: [0x41bc, 0x0000], order: "CDAB" },
    expected: 2.3579e-41,
    tolerance: 1e-3,
    note: "前後のワードを入れ替えると非正規化数の約 2.358e-41 になる",
  },
  {
    id: "wordorder-badc-23.5",
    calc: "wordorder",
    input: { registers: [0x41bc, 0x0000], order: "BADC" },
    expected: -0.01177978515625,
    note: "各レジスタの中のバイトを入れ替えると 0xBC410000 で、負の小さな値になる",
  },
  {
    id: "wordorder-dcba-23.5",
    calc: "wordorder",
    input: { registers: [0x41bc, 0x0000], order: "DCBA" },
    expected: 6.7533e-41,
    tolerance: 1e-3,
    note: "4バイトを逆に並べると 0x0000BC41 で、非正規化数の約 6.753e-41 になる",
  },
  {
    id: "wordorder-cdab-21.8",
    calc: "wordorder",
    input: { registers: [0x6666, 0x41ae], order: "CDAB" },
    expected: 21.8,
    tolerance: 1e-6,
    note: "ワードを入れ替えて記録する機器の 21.8（0x41AE6666）。float32 なので 21.79999924 になる",
  },
  {
    id: "modbus-wire-40001",
    calc: "modbus_wire",
    input: { address: 40001 },
    expected: 0,
    note: "保持レジスタ 40001 は、通信では 0 始まりのアドレス 0（Modbus Application Protocol V1.1b3 §4.4）",
  },
  {
    id: "modbus-wire-40101",
    calc: "modbus_wire",
    input: { address: 40101 },
    expected: 100,
    note: "仕様書の 40101 は保持レジスタ 101 番。要求 PDU には 100 を書く（pymodbus の address=100）",
  },
  {
    id: "modbus-wire-400201",
    calc: "modbus_wire",
    input: { address: 400201 },
    expected: 200,
    note: "6桁表記 400201 は保持レジスタ 201 番、通信では 200",
  },
  {
    id: "nodeid-string",
    calc: "nodeid",
    input: { ns: 2, id: "AHU-1.RA-T" },
    expected: "ns=2;s=AHU-1.RA-T",
    note: "NodeId の文字列表記（OPC 10000-6 §5.3.1.10）",
  },
  {
    id: "nodeid-numeric",
    calc: "nodeid",
    input: { ns: 4, id: 6012 },
    expected: "ns=4;i=6012",
    note: "数値の識別子は i= で書く",
  },
  {
    id: "oid-ups-battery-temperature",
    calc: "oid",
    input: { arcs: [1, 3, 6, 1, 2, 1, 33, 1, 2, 7] },
    expected: "1.3.6.1.2.1.33.1.2.7.0",
    note: "UPS-MIB upsBatteryTemperature（RFC 1628）。値が1つだけのオブジェクトは末尾に .0 を付けて GET する",
  },
  {
    id: "oid-sysuptime",
    calc: "oid",
    input: { arcs: [1, 3, 6, 1, 2, 1, 1, 3] },
    expected: "1.3.6.1.2.1.1.3.0",
    note: "sysUpTime.0（RFC 3418）",
  },
  {
    id: "bacnet-object-ai3",
    calc: "bacnet_object",
    input: { type: "analog-input", instance: 3 },
    expected: "analog-input,3",
    note: "オブジェクトは種別とインスタンス番号の組で指す（ASHRAE 135 §12）",
  },
  {
    id: "broadcast-192-0-2-0-24",
    calc: "broadcast",
    input: { network: "192.0.2.0/24" },
    expected: "192.0.2.255",
    note: "/24 のブロードキャストアドレスは末尾 .255（文書用の 192.0.2.0/24, RFC 5737）",
  },
  {
    id: "broadcast-203-0-113-0-26",
    calc: "broadcast",
    input: { network: "203.0.113.0/26" },
    expected: "203.0.113.63",
    note: "/26 は 64 アドレス。ブロードキャストは .63",
  },
  {
    id: "hosts-24",
    calc: "hosts",
    input: { network: "192.0.2.0/24" },
    expected: 254,
    note: "/24 で使えるホストは 256 − 2 = 254",
  },
  {
    id: "hosts-26",
    calc: "hosts",
    input: { network: "203.0.113.0/26" },
    expected: 62,
    note: "/26 で使えるホストは 64 − 2 = 62",
  },
  {
    id: "iso-ts-jst",
    calc: "iso_ts",
    input: { epoch_ms: 1796011500000, offset_min: 540 },
    expected: "2026-11-30T13:05:00+09:00",
    note: "2026-11-30 04:05:00 UTC を日本時間（+09:00）の RFC 3339 で書く",
  },
];
