import type { TestVector } from "./vectors";

/**
 * Test vectors of units 5-6 (clock.ts) and 5-8 (statusmap.ts), spread into TEST_VECTORS. Worked by
 * hand. 5-6: gateway_ts = true read time + the gateway clock's offset (facility-point-gateway stamps
 * json_v1's timestamp with its host's clock). 5-8: facility-point-gateway's mapping.py
 * `_quality_for` — OPC UA Bad first, then no answer, then OPC UA Uncertain, then BACnet fault →
 * bad, overridden / in-alarm → uncertain, out-of-service → uncertain; valuecheck.py only lowers
 * good to uncertain.
 */

// 5-6 予想: P-1's fault read by GW-2 at true 13:00; AHU-1 supply air read by GW-1 at true 13:02 / 13:03.
const P1 = 13 * 60;

export const THEME568_VECTORS: readonly TestVector[] = [
  {
    id: "clock-gap-ahead4",
    calc: "clock_gap",
    input: { a_real: P1 + 2, a_offset: 0, b_real: P1, b_offset: 4 },
    expected: 2,
    note: "5-6-a: GW-2 が4分進むと、13:00 の故障は 13:04 で入り、13:02 の給気温度の2分あとに並ぶ",
  },
  {
    id: "clock-gap-ahead4-wrongway",
    calc: "clock_gap",
    input: { a_real: P1 + 2, a_offset: 0, b_real: P1, b_offset: -4 },
    expected: -6,
    note: "5-6-a の誤り（5-6-b の答え）: 進んだ分を引くと 12:56 になり、6分前に見える",
  },
  {
    id: "clock-gap-touch-ahead4",
    calc: "clock_gap",
    input: { a_real: 10 * 60 + 3, a_offset: 4, b_real: 10 * 60 + 6, b_offset: 0 },
    expected: -1,
    note: "5-6 触る: GW-2 が4分進むと、10:03 の故障の解消が 10:07 で入り、10:06 の下がり始めより1分あとに並ぶ",
  },
  {
    id: "clock-gap-ahead6",
    calc: "clock_gap",
    input: { a_real: P1 + 3, a_offset: 0, b_real: P1, b_offset: 6 },
    expected: 3,
    note: "5-6-h: 6分進み、給気温度は 13:03。13:06 と 13:03 で3分あと",
  },
  {
    id: "clock-gap-true",
    calc: "clock_gap",
    input: { a_real: P1 + 2, a_offset: 0, b_real: P1, b_offset: 0 },
    expected: -2,
    note: "時計が合っていれば、故障は給気温度の2分前",
  },
  {
    id: "clock-stamp-after-received",
    calc: "clock_stamp_minus_received",
    input: { offset: 5 },
    expected: 5,
    note: "5分進んだ時計の gateway_ts は、すぐ届いた値の received_ts より5分あと",
  },
  {
    id: "clock-window-count",
    calc: "clock_window_count",
    input: { from: 13 * 60, to: 14 * 60, offset: 5, interval: 1 },
    expected: 60,
    note: "5-6 確認: 5分進んでも、13:00〜14:00（14:00 は入れない）の gateway_ts の値は60個のまま",
  },
  {
    id: "clock-window-first",
    calc: "clock_window_first",
    input: { from: 13 * 60, to: 14 * 60, offset: 5, interval: 1 },
    expected: "12:55",
    note: "5-6 確認: 区間の最初の値は、実際には 12:55 に読んだ値",
  },
  {
    id: "clock-window-last",
    calc: "clock_window_last",
    input: { from: 13 * 60, to: 14 * 60, offset: 5, interval: 1 },
    expected: "13:54",
    note: "5-6 確認: 最後は 13:54 に読んだ値。13:55〜13:59 に読んだ値は 14:00 からの区間に入る",
  },
  {
    id: "clock-window-true",
    calc: "clock_window_first",
    input: { from: 13 * 60, to: 14 * 60, offset: 0, interval: 1 },
    expected: "13:00",
    note: "時計が合っていれば、区間の最初は 13:00 に読んだ値",
  },
  {
    id: "status-none",
    calc: "bac_quality",
    input: { bits: [] },
    expected: "good",
    note: "4つのビットがどれも立っていなければ good",
  },
  {
    id: "status-fault",
    calc: "bac_quality",
    input: { bits: ["fault"] },
    expected: "bad",
    note: "5-8-a・h: FAULT は bad（mapping.py _quality_for）",
  },
  {
    id: "status-fault-value",
    calc: "bac_value",
    input: { value: 24.3 },
    expected: 24.3,
    note: "BACnet の FAULT の回も、読んだ値はそのまま value に入る",
  },
  {
    id: "status-overridden",
    calc: "bac_quality",
    input: { bits: ["overridden"] },
    expected: "uncertain",
    note: "5-8-b: OVERRIDDEN は uncertain",
  },
  {
    id: "status-in-alarm",
    calc: "bac_quality",
    input: { bits: ["in_alarm"] },
    expected: "uncertain",
    note: "IN_ALARM も、この製品は uncertain",
  },
  {
    id: "status-fault-and-alarm",
    calc: "bac_quality",
    input: { bits: ["in_alarm", "fault"] },
    expected: "bad",
    note: "FAULT が重なれば bad（FAULT を先に見る）",
  },
  {
    id: "status-oos-in-range",
    calc: "bac_quality",
    input: { bits: ["out_of_service"], value: 24.0, valid_min: 0, valid_max: 50 },
    expected: "uncertain",
    note: "5-8 確認: OUT_OF_SERVICE は uncertain。値が範囲の中でも good には戻らない",
  },
  {
    id: "status-oos-fault",
    calc: "bac_quality",
    input: { bits: ["fault", "out_of_service"], value: 24.0, valid_min: 0, valid_max: 50 },
    expected: "bad",
    note: "5-8 確認: FAULT も立てば、範囲の中でも bad",
  },
  {
    id: "status-good-out-of-range",
    calc: "bac_quality",
    input: { bits: [], value: 85.0, valid_min: 0, valid_max: 50 },
    expected: "uncertain",
    note: "印がなくても、範囲の外の値は uncertain に下がる（5-7）",
  },
  {
    id: "status-no-answer",
    calc: "bac_value",
    input: { value: 24.3, answered: false },
    expected: "null",
    note: "返事がなかった回は value null（comm_error）",
  },
  {
    id: "ua-uncertain",
    calc: "ua_quality",
    input: { status: "uncertain" },
    expected: "uncertain",
    note: "OPC UA の Uncertain は uncertain（値も送る）",
  },
  {
    id: "ua-bad",
    calc: "ua_quality",
    input: { status: "bad" },
    expected: "bad",
    note: "OPC UA の Bad は bad",
  },
  {
    id: "ua-bad-value",
    calc: "ua_value",
    input: { status: "bad", value: 7.4 },
    expected: "null",
    note: "OPC UA の Bad の回は、値を送らない（opcua/client.py）",
  },
  {
    id: "ua-none",
    calc: "ua_quality",
    input: { status: "none" },
    expected: "comm_error",
    note: "返事がなかった回は comm_error",
  },
];
