import type { TestVector } from "./vectors";

/**
 * Test vectors of units 3-7 and 3-8, spread into TEST_VECTORS. Worked by hand:
 *
 * - 3-7: the namespace index is the URI's position in the server's table, counted from 0
 *   (OPC 10000-3 §5.2.2: a client shall not assume it will not change). The product's
 *   node_id takes "ns=<n>;" + i=/s=/g=/b= only (models.py `_OPCUA_NODE_ID_RE`).
 * - 3-8: RFC 2578 §7 (scalar → .0, column → INDEX) and RFC 3416 §4.2.1 (exact match → value;
 *   no object as prefix → noSuchObject; otherwise noSuchInstance), against UPS-1's agent.
 */
const NS0 = "http://opcfoundation.org/UA/";
const SRV = "urn:dojo:opcua-server";
const BLDG = "urn:dojo:bldg-a";
const DIAG = "urn:vendor:diagnostics";
const ENERGY = "urn:vendor:energy";
const ALARM = "urn:vendor:alarms";
const HIST = "urn:vendor:history";
const LOG = "urn:vendor:log";

export const ADDRNAMES_VECTORS: readonly TestVector[] = [
  {
    id: "ua-ns-two-before",
    calc: "ua_ns_after",
    input: { before: [NS0, SRV, BLDG], after: [NS0, SRV, DIAG, ENERGY, BLDG], ns: 2 },
    expected: 4,
    note: "前に2つ増えると、urn:dojo:bldg-a は 0 から数えて 4 の位置",
  },
  {
    id: "ua-ns-three-before-one-after",
    calc: "ua_ns_after",
    input: { before: [NS0, SRV, BLDG], after: [NS0, SRV, DIAG, ENERGY, ALARM, BLDG, HIST], ns: 2 },
    expected: 5,
    note: "後ろに増えた名前空間は、番号を動かさない",
  },
  {
    id: "ua-ns-four-before",
    calc: "ua_ns_after",
    input: { before: [NS0, SRV, BLDG], after: [NS0, SRV, DIAG, ENERGY, ALARM, LOG, BLDG], ns: 2 },
    expected: 6,
    note: "前に4つ増えると 6",
  },
  {
    id: "ua-ns-unchanged",
    calc: "ua_ns_after",
    input: { before: [NS0, SRV, BLDG], after: [NS0, SRV, BLDG, DIAG], ns: 2 },
    expected: 2,
    note: "前に増えなければ番号は変わらない",
  },
  {
    id: "ua-accept-string",
    calc: "ua_node_id_accepted",
    input: { text: "ns=2;s=AHU-1.RA-T" },
    expected: "yes",
    note: "ns= と s= の形は points.csv に書ける",
  },
  {
    id: "ua-accept-numeric",
    calc: "ua_node_id_accepted",
    input: { text: "ns=2;i=5101" },
    expected: "yes",
    note: "数字の識別子 i= も書ける",
  },
  {
    id: "ua-refuse-display-name",
    calc: "ua_node_id_accepted",
    input: { text: "還気温度" },
    expected: "no",
    note: "DisplayName だけでは、製品は設定を読み込まない",
  },
  {
    id: "ua-refuse-nsu",
    calc: "ua_node_id_accepted",
    input: { text: `nsu=${BLDG};s=AHU-1.RA-T` },
    expected: "no",
    note: "nsu= の形は OPC 10000-6 §5.1.12 にあるが、この製品の node_id は受け付けない",
  },
  {
    id: "ua-display-twice",
    calc: "ua_display_count",
    input: { name: "還気温度", locale: "ja" },
    expected: 2,
    note: "AHU-1 と AHU-4 の還気温度は、DisplayName が同じ",
  },
  {
    id: "ua-display-en",
    calc: "ua_display_count",
    input: { name: "還気温度", locale: "en" },
    expected: 0,
    note: "英語の表示では DisplayName が Return air temperature に変わる",
  },
  {
    id: "ua-resolve-ahu1",
    calc: "ua_resolve",
    input: { node_id: "ns=2;s=AHU-1.RA-T" },
    expected: "還気温度",
    note: "AHU-1 の還気温度",
  },
  {
    id: "ua-resolve-old-index",
    calc: "ua_resolve",
    input: { node_id: "ns=4;s=AHU-1.RA-T" },
    expected: "none",
    note: "この木では ns=4 の点はない",
  },
  {
    id: "snmp-battery-temperature",
    calc: "snmp_get",
    input: { oid: "1.3.6.1.2.1.33.1.2.7.0" },
    expected: "24",
    note: "upsBatteryTemperature.0（スカラー）は値が返る",
  },
  {
    id: "snmp-battery-temperature-no-instance",
    calc: "snmp_get",
    input: { oid: "1.3.6.1.2.1.33.1.2.7" },
    expected: "noSuchInstance",
    note: "オブジェクトの番号そのものは、インスタンスではない",
  },
  {
    id: "snmp-uptime",
    calc: "snmp_get",
    input: { oid: "1.3.6.1.2.1.1.3.0" },
    expected: "8640000",
    note: "sysUpTime.0（RFC 3418、1/100秒）",
  },
  {
    id: "snmp-uptime-no-instance",
    calc: "snmp_get",
    input: { oid: "1.3.6.1.2.1.1.3" },
    expected: "noSuchInstance",
    note: "末尾の .0 を付けない sysUpTime",
  },
  {
    id: "snmp-output-voltage-2",
    calc: "snmp_get",
    input: { oid: "1.3.6.1.2.1.33.1.4.4.1.2.2" },
    expected: "201",
    note: "upsOutputVoltage の2行目（出力の2本目）",
  },
  {
    id: "snmp-output-voltage-0",
    calc: "snmp_get",
    input: { oid: "1.3.6.1.2.1.33.1.4.4.1.2.0" },
    expected: "noSuchInstance",
    note: "表の列に .0 の行はない（線の番号は1から）",
  },
  {
    id: "snmp-output-voltage-4",
    calc: "snmp_get",
    input: { oid: "1.3.6.1.2.1.33.1.4.4.1.2.4" },
    expected: "noSuchInstance",
    note: "出力は3本なので4行目はない",
  },
  {
    id: "snmp-battery-branch",
    calc: "snmp_get",
    input: { oid: "1.3.6.1.2.1.33.1.2" },
    expected: "noSuchObject",
    note: "枝（upsBattery）には値がなく、どのオブジェクトもこの名前の頭にない",
  },
  {
    id: "snmp-num-lines",
    calc: "snmp_get",
    input: { oid: "1.3.6.1.2.1.33.1.4.3.0" },
    expected: "3",
    note: "upsOutputNumLines.0 は出力の線の数",
  },
  {
    id: "snmp-suffix-scalar",
    calc: "snmp_suffix",
    input: { kind: "scalar" },
    expected: ".0",
    note: "スカラーは .0",
  },
  {
    id: "snmp-suffix-row-3",
    calc: "snmp_suffix",
    input: { kind: "column", index: 3 },
    expected: ".3",
    note: "表の列は行のインデックス",
  },
  {
    id: "snmp-suffix-row-2",
    calc: "snmp_suffix",
    input: { kind: "column", index: 2 },
    expected: ".2",
    note: "2本目は .2",
  },
];
