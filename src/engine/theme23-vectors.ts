import type { TestVector } from "./vectors";

/**
 * Test vectors of units 2-5, 3-5 and 3-6 (spread into TEST_VECTORS, L-270).
 * Never edit an existing one; add new ones.
 */

/** 3-5: AHU-8 as the device holds it (0-based holding register addresses). */
const AHU8 = { 10: 24.6, 11: 20.3, 12: 16.2, 13: 8.4, 14: 45 };
/** 3-6: the BACnet/IP devices on 192.0.2.0/24 (instance, IP address). */
const BACNET = [
  { instance: 1201, ip: "192.0.2.21" },
  { instance: 1202, ip: "192.0.2.102" },
  { instance: 1203, ip: "192.0.2.103" },
  { instance: 3101, ip: "192.0.2.131" },
  { instance: 3102, ip: "192.0.2.132" },
  { instance: 3103, ip: "192.0.2.133" },
  { instance: 4001, ip: "192.0.2.141" },
];

export const THEME23_VECTORS: readonly TestVector[] = [
  {
    id: "bulk-fc03-125",
    calc: "bulk_reply",
    input: { quantity: 125 },
    expected: "値 125 個",
    note: "Modbus V1.1b3 §6.3: Quantity of Registers は 1 to 125 (0x7D)",
  },
  {
    id: "bulk-fc03-126",
    calc: "bulk_reply",
    input: { quantity: 126 },
    expected: "例外 03",
    note: "§6.3 Figure 13: 0x0001 ≤ Quantity ≤ 0x007D でなければ ExceptionCode = 03（§7 ILLEGAL DATA VALUE）",
  },
  {
    id: "bulk-fc03-0",
    calc: "bulk_reply",
    input: { quantity: 0 },
    expected: "例外 03",
    note: "0 個も 1〜125 の外",
  },
  {
    id: "bulk-500-one-by-one",
    calc: "bulk_round_s",
    input: { requests: 500, seconds: 0.05 },
    expected: 25,
    note: "1点ずつ 500 回 × 0.05 秒 = 25 秒（同じ機器の要求は1つずつ）",
  },
  {
    id: "bulk-500-fits-1s",
    calc: "bulk_fits",
    input: { points: 500, per: 1, seconds: 0.05, interval: 1 },
    expected: "収まらない",
    note: "25 秒は 1 秒の間隔を超える",
  },
  {
    id: "bulk-60-fits-5s",
    calc: "bulk_fits",
    input: { points: 60, per: 1, seconds: 0.05, interval: 5 },
    expected: "収まる",
    note: "60 回 × 0.05 秒 = 3 秒は 5 秒に収まる",
  },
  {
    id: "bulk-500-by-125",
    calc: "bulk_requests",
    input: { points: 500, per: 125 },
    expected: 4,
    note: "500 ÷ 125 = 4 回",
  },
  {
    id: "bulk-500-by-64",
    calc: "bulk_requests",
    input: { points: 500, per: 64 },
    expected: 8,
    note: "facility-point-gateway の既定 max_block_registers 64: 64 × 7 = 448、残り 52 で 8 回",
  },
  {
    id: "bulk-300-by-125",
    calc: "bulk_requests",
    input: { points: 300, per: 125 },
    expected: 3,
    note: "125・125・50 の 3 回",
  },
  {
    id: "bulk-125-twice",
    calc: "bulk_covered",
    input: { per: 125, requests: 2 },
    expected: 250,
    note: "125 個ずつ 2 回では 250 個までで、300 個に足りない",
  },
  {
    id: "bulk-blocks-300-64",
    calc: "bulk_blocks",
    input: { first: 0, last: 299, max: 64 },
    expected: 5,
    note: "続き番号の 300 個を 64 個ずつ: 64 × 4 = 256、残り 44 で 5 回（modbus/blocks.py plan_blocks と同じ）",
  },
  {
    id: "bulk-blocks-gap",
    calc: "bulk_blocks",
    input: { first: 0, last: 9, skip: [5], max: 64 },
    expected: 2,
    note: "番号の間が1つ空くと、その番号は読まずに 0〜4 と 6〜9 の 2 回に分かれる（gap は埋めない）",
  },
  {
    id: "bulk-500-by-126-last",
    calc: "bulk_last",
    input: { points: 500, per: 126 },
    expected: 122,
    note: "126・126・126 のあと、残りは 500 − 126 × 3 = 122 個（アドレス 378〜499）",
  },
  {
    id: "bulk-500-by-126-delivered",
    calc: "bulk_delivered",
    input: { points: 500, per: 126 },
    expected: 122,
    note: "126 個の3回は例外 03、最後の 122 個は 1〜125 に入るので値が届く（Modbus V1.1b3 §6.3）",
  },
  {
    id: "bulk-500-by-64-last",
    calc: "bulk_last",
    input: { points: 500, per: 64 },
    expected: 52,
    note: "64 × 7 = 448、最後の要求は 52 個",
  },
  {
    id: "bulk-500-by-64-delivered",
    calc: "bulk_delivered",
    input: { points: 500, per: 64 },
    expected: 500,
    note: "どの要求も 1〜125 に入るので、500 個すべて届く",
  },
  {
    id: "bulk-sendable-0.05",
    calc: "bulk_sendable",
    input: { seconds: 0.05 },
    expected: 20,
    note: "返事を待ってから次を送るので、1回 0.05 秒なら 1 秒に 20 回まで",
  },
  {
    id: "verify-shifted-read",
    calc: "verify_read",
    input: { values: AHU8, address: 11 },
    expected: 20.3,
    note: "資料の給気温度の番地 11 には、機器では別の点（混合空気温度）があり、例外にならずにその値が返る",
  },
  {
    id: "verify-shifted-disagrees",
    calc: "verify_agrees",
    input: { values: AHU8, address: 11, meter: 16, tolerance: 0.5 },
    expected: "合わない",
    note: "20.3℃ と計器の 16.0℃ は ±0.5℃ に入らない",
  },
  {
    id: "verify-right-agrees",
    calc: "verify_agrees",
    input: { values: AHU8, address: 10, meter: 24.8, tolerance: 0.5 },
    expected: "合う",
    note: "還気温度 24.6℃ と計器の 24.8℃ は ±0.5℃ に入る",
  },
  {
    id: "verify-neighbour-12",
    calc: "verify_neighbour",
    input: { values: AHU8, address: 11, meter: 16, tolerance: 0.5 },
    expected: 12,
    note: "隣の番地 12 の 16.2℃ が計器の 16.0℃ と合う",
  },
  {
    id: "verify-past-end",
    calc: "verify_read",
    input: { values: { 0: 23.1, 1: 15.8, 2: 7.9, 3: 41 }, address: 4 },
    expected: "例外 02",
    note: "機器の最後の番地 3 の次を読むと、例外 02（3-2 の modbusRead）",
  },
  {
    id: "whois-1201-1203",
    calc: "whois_replies",
    input: { devices: BACNET, cidr: "192.0.2.0/24", low: 1201, high: 1203 },
    expected: 3,
    note: "下限と上限を含む: 1201・1202・1203（bacpypes3 do_WhoIsRequest は low より小さいか high より大きいときだけ黙る）",
  },
  {
    id: "whois-3102-3102",
    calc: "whois_replies",
    input: { devices: BACNET, cidr: "192.0.2.0/24", low: 3102, high: 3102 },
    expected: 1,
    note: "下限と上限が同じなら、その番号の1台",
  },
  {
    id: "whois-no-range",
    calc: "whois_replies",
    input: { devices: BACNET, cidr: "192.0.2.0/24" },
    expected: 7,
    note: "範囲がなければ、放送が着いた全部の機器が答える",
  },
  {
    id: "whois-reached-with-range",
    calc: "whois_reached",
    input: { devices: BACNET, cidr: "192.0.2.0/24", low: 1201, high: 1201 },
    expected: 7,
    note: "範囲を付けても、放送が着く機器はサブネットで決まる（1-9）",
  },
  {
    id: "whois-none",
    calc: "whois_replies",
    input: { devices: BACNET, cidr: "192.0.2.0/24", low: 5000, high: 5099 },
    expected: 0,
    note: "範囲に入る機器がなければ、返事は来ない",
  },
];
