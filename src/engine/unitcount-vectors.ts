import type { TestVector } from "./vectors";

/**
 * Test vectors of units 4-7 and 4-8, spread into TEST_VECTORS. Worked by hand:
 *
 * - 4-7: t/℃ = (t/℉ − 32) × 5 ÷ 9, rounded to 0.1. Thirty minutes at 40 kW and thirty at
 *   50 kW, read once a minute, are 45 kWh (mean 45 kW × 1 h); the 60 readings added up are 2700.
 * - 4-8: a meter counting 0〜999999 has 1000000 values per turn; a Counter32 has 2^32
 *   (RFC 2578 §7.1.6). sysUpTime going back means the agent started again (RFC 3418).
 */
const UPS_TOP = 4294967295;

export const UNITCOUNT_VECTORS: readonly TestVector[] = [
  // ---- 4-7 ℃ and ℉
  {
    id: "eu-graph-23-degf",
    calc: "graph_celsius",
    input: { value: 23, unit: "degF" },
    expected: -5,
    note: "(23 − 32) × 5 ÷ 9 = −5",
  },
  {
    id: "eu-graph-77-degc",
    calc: "graph_celsius",
    input: { value: 77, unit: "degC" },
    expected: 77,
    note: "degC はそのまま描く",
  },
  {
    id: "eu-graph-50-degf",
    calc: "graph_celsius",
    input: { value: 50, unit: "degF" },
    expected: 10,
    note: "(50 − 32) × 5 ÷ 9 = 10",
  },
  {
    id: "eu-graph-23-degc",
    calc: "graph_celsius",
    input: { value: 23, unit: "degC" },
    expected: 23,
    note: "4-7-a の近い誤り: 直さずに描く",
  },
  {
    id: "eu-graph-77-degf",
    calc: "graph_celsius",
    input: { value: 77, unit: "degF" },
    expected: 25,
    note: "(77 − 32) × 5 ÷ 9 = 25",
  },
  {
    id: "eu-graph-50-degc",
    calc: "graph_celsius",
    input: { value: 50, unit: "degC" },
    expected: 50,
    note: "4-7-h の近い誤り",
  },
  { id: "eu-minus32-23", calc: "minus_32", input: { value: 23 }, expected: -9, note: "× 5 ÷ 9 を忘れた形" },
  { id: "eu-minus32-77", calc: "minus_32", input: { value: 77 }, expected: 45, note: "× 5 ÷ 9 を忘れた形" },
  { id: "eu-minus32-50", calc: "minus_32", input: { value: 50 }, expected: 18, note: "× 5 ÷ 9 を忘れた形" },
  { id: "eu-ftoc-68", calc: "f_to_c", input: { f: 68 }, expected: 20, note: "(68 − 32) × 5 ÷ 9 = 20" },
  { id: "eu-ftoc-22", calc: "f_to_c", input: { f: 22 }, expected: -5.6, note: "−10 × 5 ÷ 9 = −5.56" },
  { id: "eu-ftoc-21.5", calc: "f_to_c", input: { f: 21.5 }, expected: -5.8, note: "−10.5 × 5 ÷ 9 = −5.83" },
  { id: "eu-ftoc-23", calc: "f_to_c", input: { f: 23 }, expected: -5, note: "−9 × 5 ÷ 9 = −5" },
  { id: "eu-ftoc-25.5", calc: "f_to_c", input: { f: 25.5 }, expected: -3.6, note: "−6.5 × 5 ÷ 9 = −3.61" },
  { id: "eu-ftoc-26", calc: "f_to_c", input: { f: 26 }, expected: -3.3, note: "−6 × 5 ÷ 9 = −3.33" },
  { id: "eu-ftoc-24", calc: "f_to_c", input: { f: 24 }, expected: -4.4, note: "−8 × 5 ÷ 9 = −4.44" },
  { id: "eu-ctof-25", calc: "c_to_f", input: { c: 25 }, expected: 77, note: "25 × 9 ÷ 5 + 32 = 77" },
  // ---- 4-7 kW and kWh
  {
    id: "eu-hour-kw",
    calc: "cloud_energy",
    input: {
      runs: [
        [40, 30],
        [50, 30],
      ],
      unit: "kW",
    },
    expected: 45,
    note: "平均 45 kW × 1時間",
  },
  {
    id: "eu-hour-kwh",
    calc: "cloud_energy",
    input: {
      runs: [
        [40, 30],
        [50, 30],
      ],
      unit: "kWh",
    },
    expected: 2700,
    note: "60回の値を足すと 2700（60倍）",
  },
  {
    id: "eu-steady-10kw-2h",
    calc: "steady_kwh",
    input: { kw: 10, minutes: 120 },
    expected: 20,
    note: "10 kW を2時間で 20 kWh",
  },
  {
    id: "eu-steady-45kw-1min",
    calc: "steady_kwh",
    input: { kw: 45, minutes: 1 },
    expected: 0.75,
    note: "45 ÷ 60 = 0.75 kWh",
  },
  // ---- 4-8 PM-9 (0〜999999 kWh)
  {
    id: "ct-pm9-a",
    calc: "wrap_delta",
    input: { prev: 999990, cur: 15, max: 999999 },
    expected: 25,
    note: "9 + 1 + 15",
  },
  {
    id: "ct-pm9-b",
    calc: "wrap_delta",
    input: { prev: 999985, cur: 6, max: 999999 },
    expected: 21,
    note: "14 + 1 + 6",
  },
  {
    id: "ct-pm9-h",
    calc: "wrap_delta",
    input: { prev: 999970, cur: 12, max: 999999 },
    expected: 42,
    note: "29 + 1 + 12",
  },
  {
    id: "ct-pm9-touch",
    calc: "wrap_delta",
    input: { prev: 999982, cur: 8, max: 999999 },
    expected: 26,
    note: "触るの一周（1時間に 26 kWh）",
  },
  {
    id: "ct-raw-a",
    calc: "raw_delta",
    input: { prev: 999990, cur: 15 },
    expected: -999975,
    note: "差だけではマイナス",
  },
  {
    id: "ct-raw-b",
    calc: "raw_delta",
    input: { prev: 999985, cur: 6 },
    expected: -999979,
    note: "差だけではマイナス",
  },
  {
    id: "ct-raw-h",
    calc: "raw_delta",
    input: { prev: 999970, cur: 12 },
    expected: -999958,
    note: "差だけではマイナス",
  },
  {
    id: "ct-raw-touch",
    calc: "raw_delta",
    input: { prev: 999982, cur: 8 },
    expected: -999974,
    note: "触るの一周",
  },
  {
    id: "ct-pm9-add",
    calc: "wrap_add",
    input: { max: 999999 },
    expected: 1000000,
    note: "0〜999999 は 1000000 通り",
  },
  // ---- 4-8 UPS-1 Counter32 and sysUpTime
  {
    id: "ct-c32-add",
    calc: "wrap_add",
    input: { max: UPS_TOP },
    expected: 4294967296,
    note: "Counter32 は 2^32 通り",
  },
  {
    id: "ct-ups-wrap",
    calc: "wrap_delta",
    input: { prev: 4294840000, cur: 112704, max: UPS_TOP },
    expected: 240000,
    note: "127296 + 112704",
  },
  {
    id: "ct-ups-wrap-raw",
    calc: "raw_delta",
    input: { prev: 4294840000, cur: 112704 },
    expected: -4294727296,
    note: "一周の回の差",
  },
  {
    id: "ct-ups-reboot-raw",
    calc: "raw_delta",
    input: { prev: 112704, cur: 40000 },
    expected: -72704,
    note: "再起動の回の差もマイナス",
  },
  {
    id: "ct-ups-usable-wrap",
    calc: "usable_delta",
    input: { prev: 4294840000, prev_uptime: 9000000, cur: 112704, cur_uptime: 9360000 },
    expected: 240000,
    note: "sysUpTime が進んでいれば一周",
  },
  {
    id: "ct-ups-usable-reboot",
    calc: "usable_delta",
    input: { prev: 112704, prev_uptime: 9360000, cur: 40000, cur_uptime: 60000 },
    expected: "restart",
    note: "sysUpTime が戻れば再起動で、差は使わない",
  },
  {
    id: "ct-ups-usable-reboot-plus",
    calc: "usable_delta",
    input: { prev: 30000, prev_uptime: 9360000, cur: 40000, cur_uptime: 60000 },
    expected: "restart",
    note: "差がプラスでも、sysUpTime が戻れば使わない",
  },
  {
    id: "ct-uptime-10min",
    calc: "uptime_ticks",
    input: { minutes: 10 },
    expected: 60000,
    note: "sysUpTime は 1/100 秒の数なので、10分で 60000",
  },
  {
    id: "ct-uptime-1h",
    calc: "uptime_ticks",
    input: { minutes: 60 },
    expected: 360000,
    note: "1時間で 360000（3-8 と同じ進み方）",
  },
  {
    id: "ct-uptime-wrap-days",
    calc: "uptime_wrap_days",
    input: {},
    expected: 497,
    note: "2^32 / 100 秒 = 約 497.1 日で sysUpTime は 0 に戻る（RFC 2578 TimeTicks）",
  },
];
