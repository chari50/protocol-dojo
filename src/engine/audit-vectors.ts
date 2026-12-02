import type { TestVector } from "./vectors";

/**
 * Unit 8-7 (audit.ts). The document numbers follow Modbus V1.1b3 §4.4 (an item numbered X is
 * addressed X−1 in the PDU) and the 5-digit convention of device documents (3-3); the read
 * function codes are §6.1–§6.4 (3-2); the scale is multiplied (1-4, facility-point-gateway's
 * value = raw × scale + offset).
 */
export const AUDIT_VECTORS: readonly TestVector[] = [
  // ---- 予想: the three versions
  {
    id: "audit-predict-a",
    calc: "audit_errors",
    input: {
      settings: [
        ["fc", "40031", 3],
        ["address", "40031", 31],
        ["scale", 0.1, 0.1],
      ],
    },
    expected: 1,
    note: "40031 は保持レジスタの31番目。03 で読むのも ×0.1 も合っていて、要求のアドレス 31 だけが誤り（30）",
  },
  {
    id: "audit-predict-b",
    calc: "audit_errors",
    input: {
      settings: [
        ["fc", "30016", 3],
        ["address", "30016", 15],
        ["scale", 0.1, 1],
      ],
    },
    expected: 2,
    note: "30016 は入力レジスタなので 04。アドレス 15 は合っている。×0.1 を掛けずに送るのは誤り",
  },
  {
    id: "audit-predict-h",
    calc: "audit_errors",
    input: {
      settings: [
        ["fc", "40018", 4],
        ["address", "40018", 40018],
        ["scale", 0.1, 10],
      ],
    },
    expected: 3,
    note: "40018 は保持レジスタ（03）・アドレス 17・×0.1。04・40018・×10 はどれも誤り",
  },
  // ---- 触る: the three parts of AHU-5's design
  {
    id: "audit-touch-part1",
    calc: "audit_errors",
    input: {
      settings: [
        ["fine"],
        ["table", "30012", "holding_register"],
        ["address", "30012", 12],
        [
          ["table", "30013", "input_register"],
          ["address", "30013", 12],
        ],
      ],
    },
    expected: 2,
    note: "給気温度は入力レジスタで、アドレスは 11。還気温度（30013）の input_register・12 は合っている",
  },
  {
    id: "audit-touch-part2",
    calc: "audit_errors",
    input: { settings: [["scale", 0.1, 1], ["scale", 0.1, 0.1], ["time", "received"], ["fine"]] },
    expected: 2,
    note: "scale を空（1）のままにするのと、クラウドが受け取った時刻を値の時刻にするのが誤り",
  },
  {
    id: "audit-touch-part3",
    calc: "audit_errors",
    input: { settings: [["write", 6], ["fine"], ["secret", "token", "abc123"], ["fine"]] },
    expected: 2,
    note: "機能コード 06 で書くのと、gateway.yaml に token の中身を書くのが誤り",
  },
  // ---- addresses and function codes
  {
    id: "audit-addr-40031",
    calc: "audit_address",
    input: { doc: "40031" },
    expected: 30,
    note: "31番目 − 1",
  },
  {
    id: "audit-addr-30016",
    calc: "audit_address",
    input: { doc: "30016" },
    expected: 15,
    note: "16番目 − 1",
  },
  {
    id: "audit-addr-40018",
    calc: "audit_address",
    input: { doc: "40018" },
    expected: 17,
    note: "18番目 − 1",
  },
  {
    id: "audit-addr-30012",
    calc: "audit_address",
    input: { doc: "30012" },
    expected: 11,
    note: "12番目 − 1",
  },
  {
    id: "audit-addr-30013",
    calc: "audit_address",
    input: { doc: "30013" },
    expected: 12,
    note: "13番目 − 1",
  },
  {
    id: "audit-addr-30101",
    calc: "audit_address",
    input: { doc: "30101" },
    expected: 100,
    note: "101番目 − 1",
  },
  {
    id: "audit-addr-10003",
    calc: "audit_address",
    input: { doc: "10003" },
    expected: 2,
    note: "入力ビットの3番目 − 1",
  },
  { id: "audit-fc-40031", calc: "audit_fc", input: { doc: "40031" }, expected: 3, note: "保持レジスタは 03" },
  { id: "audit-fc-30016", calc: "audit_fc", input: { doc: "30016" }, expected: 4, note: "入力レジスタは 04" },
  { id: "audit-fc-40018", calc: "audit_fc", input: { doc: "40018" }, expected: 3, note: "保持レジスタは 03" },
  { id: "audit-fc-30012", calc: "audit_fc", input: { doc: "30012" }, expected: 4, note: "入力レジスタは 04" },
  { id: "audit-fc-10003", calc: "audit_fc", input: { doc: "10003" }, expected: 2, note: "入力ビットは 02" },
  // ---- what is sent
  {
    id: "audit-sent-162-1",
    calc: "audit_sent",
    input: { raw: 162, scale: 1 },
    expected: 162,
    note: "掛けずに送る",
  },
  {
    id: "audit-sent-162-0.1",
    calc: "audit_sent",
    input: { raw: 162, scale: 0.1 },
    expected: 16.2,
    note: "×0.1",
  },
  {
    id: "audit-sent-241-0.1",
    calc: "audit_sent",
    input: { raw: 241, scale: 0.1 },
    expected: 24.1,
    note: "×0.1",
  },
  {
    id: "audit-sent-1023-0.1",
    calc: "audit_sent",
    input: { raw: 1023, scale: 0.1 },
    expected: 102.3,
    note: "×0.1",
  },
  {
    id: "audit-sent-98-0.01",
    calc: "audit_sent",
    input: { raw: 98, scale: 0.01 },
    expected: 0.98,
    note: "×0.01",
  },
  {
    id: "audit-sent-98-100",
    calc: "audit_sent",
    input: { raw: 98, scale: 100 },
    expected: 9800,
    note: "×100（向きの取り違え）",
  },
];
