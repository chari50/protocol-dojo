import type { TestVector } from "./vectors";

/**
 * Test vectors of units 7-5 and 7-6, spread into TEST_VECTORS. Worked by hand:
 *
 * - 7-5: 2340 + 2365 + 2410 + 2428 + 2457 = 12000, ÷ 5 = 2400 (the mean of a meter's readings,
 *   not what was used); 2457 − 2340 = 117 kWh used. The touch day's 7 readings of 還気温度・有効電力・
 *   電力量 are summed up by mean / highest / last − first. 24 hourly amounts adding up to 960 kWh
 *   have the mean 40 kWh. The near miss "the meter's number now" is the last reading (2457). The touch
 *   day's mean power 286 ÷ 7 = 40.86 kW × 6 h = 245.1 → 245 kWh, against 5464 − 5210 = 254 kWh.
 * - 7-6: series = the product of the counts (Prometheus data model: a change of any label's value
 *   makes a new time series). quality has 4 values (facility-point-gateway model.py Quality), unit
 *   one per point. A column new on every read makes one series per read: 144 reads a day at 10
 *   minutes, so 12 points are 1728 series after a day, 630720 after 365 days. timestamp rounded to
 *   the date makes one more series per point every day: 300 points are 300 after a day, 109500
 *   after 365 days.
 */
const A = [2340, 2365, 2410, 2428, 2457];
const B = [8120, 8155, 8170, 8226, 8254];
const H = [530, 562, 611, 640, 662];
const RA = [23.8, 24.3, 25.1, 25.6, 25.2, 24.6, 24.0];
const KW = [32, 41, 48, 45, 52, 38, 30];
const KWH = [5210, 5246, 5290, 5338, 5385, 5430, 5464];

export const THEME7B_VECTORS: readonly TestVector[] = [
  // ---- 7-5 予想: a meter's readings summed up by their mean
  { id: "agg-mean-a", calc: "agg_of", input: { values: A, kind: "mean" }, expected: 2400, note: "12000 ÷ 5" },
  { id: "agg-sum-a", calc: "agg_sum", input: { values: A }, expected: 12000, note: "5回の合計" },
  { id: "agg-mid-a", calc: "agg_mid", input: { values: A }, expected: 2398.5, note: "(2340 + 2457) ÷ 2" },
  {
    id: "agg-span-a",
    calc: "agg_of",
    input: { values: A, kind: "span" },
    expected: 117,
    note: "2457 − 2340",
  },
  { id: "agg-mean-b", calc: "agg_of", input: { values: B, kind: "mean" }, expected: 8185, note: "40925 ÷ 5" },
  { id: "agg-sum-b", calc: "agg_sum", input: { values: B }, expected: 40925, note: "5回の合計" },
  { id: "agg-mid-b", calc: "agg_mid", input: { values: B }, expected: 8187, note: "(8120 + 8254) ÷ 2" },
  {
    id: "agg-span-b",
    calc: "agg_of",
    input: { values: B, kind: "span" },
    expected: 134,
    note: "8254 − 8120",
  },
  { id: "agg-mean-h", calc: "agg_of", input: { values: H, kind: "mean" }, expected: 601, note: "3005 ÷ 5" },
  { id: "agg-sum-h", calc: "agg_sum", input: { values: H }, expected: 3005, note: "5回の合計" },
  { id: "agg-mid-h", calc: "agg_mid", input: { values: H }, expected: 596, note: "(530 + 662) ÷ 2" },
  { id: "agg-span-h", calc: "agg_of", input: { values: H, kind: "span" }, expected: 132, note: "662 − 530" },
  // ---- 7-5 触る: three points, three ways
  {
    id: "agg-ra-mean",
    calc: "agg_of",
    input: { values: RA, kind: "mean" },
    expected: 24.7,
    note: "172.6 ÷ 7 ≈ 24.66",
  },
  {
    id: "agg-ra-max",
    calc: "agg_of",
    input: { values: RA, kind: "max" },
    expected: 25.6,
    note: "いちばん高い回",
  },
  {
    id: "agg-ra-span",
    calc: "agg_of",
    input: { values: RA, kind: "span" },
    expected: 0.2,
    note: "24.0 − 23.8",
  },
  {
    id: "agg-kw-mean",
    calc: "agg_of",
    input: { values: KW, kind: "mean" },
    expected: 40.9,
    note: "286 ÷ 7 ≈ 40.86",
  },
  {
    id: "agg-kw-max",
    calc: "agg_of",
    input: { values: KW, kind: "max" },
    expected: 52,
    note: "いちばん高い回",
  },
  { id: "agg-kw-span", calc: "agg_of", input: { values: KW, kind: "span" }, expected: -2, note: "30 − 32" },
  {
    id: "agg-kwh-mean",
    calc: "agg_of",
    input: { values: KWH, kind: "mean" },
    expected: 5337.6,
    note: "37363 ÷ 7 ≈ 5337.57。メーターの数の平均で、使った量ではない",
  },
  {
    id: "agg-kwh-max",
    calc: "agg_of",
    input: { values: KWH, kind: "max" },
    expected: 5464,
    note: "増えるだけの値なので、最後の回",
  },
  {
    id: "agg-kwh-span",
    calc: "agg_of",
    input: { values: KWH, kind: "span" },
    expected: 254,
    note: "5464 − 5210",
  },
  { id: "agg-last-a", calc: "agg_last", input: { values: A }, expected: 2457, note: "13:00 に読んだ値" },
  { id: "agg-last-b", calc: "agg_last", input: { values: B }, expected: 8254, note: "13:00 に読んだ値" },
  { id: "agg-last-h", calc: "agg_last", input: { values: H }, expected: 662, note: "13:00 に読んだ値" },
  {
    id: "agg-kw-mean-6h",
    calc: "mean_times_hours",
    input: { values: KW, hours: 6 },
    expected: 245,
    note: "286 ÷ 7 × 6 = 245.1",
  },
  // ---- 7-5 確認: the mean of 24 hourly amounts
  {
    id: "agg-share-960-24",
    calc: "share_of",
    input: { total: 960, parts: 24 },
    expected: 40,
    note: "960 ÷ 24",
  },
  // ---- 7-6 予想: counts multiplied
  {
    id: "ser-a",
    calc: "max_series",
    input: { factors: [2, 25, 4] },
    expected: 200,
    note: "2現場 × 25点 × quality 4",
  },
  {
    id: "ser-a-noq",
    calc: "max_series",
    input: { factors: [2, 25] },
    expected: 50,
    note: "quality を数え忘れた",
  },
  { id: "ser-a-add", calc: "added_series", input: { factors: [2, 25, 4] }, expected: 54, note: "4 を足した" },
  {
    id: "ser-b",
    calc: "max_series",
    input: { factors: [2, 40, 1] },
    expected: 80,
    note: "unit は点ごとに1つ",
  },
  {
    id: "ser-b-kinds",
    calc: "max_series",
    input: { factors: [2, 40, 4] },
    expected: 320,
    note: "単位の4種類を掛けた",
  },
  { id: "ser-b-add", calc: "added_series", input: { factors: [2, 40, 4] }, expected: 84, note: "4 を足した" },
  {
    id: "ser-h",
    calc: "max_series",
    input: { factors: [3, 15, 4] },
    expected: 180,
    note: "3現場 × 15点 × 4",
  },
  {
    id: "ser-h-noq",
    calc: "max_series",
    input: { factors: [3, 15] },
    expected: 45,
    note: "quality を数え忘れた",
  },
  { id: "ser-h-add", calc: "added_series", input: { factors: [3, 15, 4] }, expected: 49, note: "4 を足した" },
  // ---- 7-6 触る: 12 points every 10 minutes
  {
    id: "ser-reads-day",
    calc: "reads_in",
    input: { interval_min: 10, days: 1 },
    expected: 144,
    note: "1440 ÷ 10",
  },
  {
    id: "ser-touch-tag",
    calc: "series_after",
    input: { points: 12, interval_min: 10, days: 365, columns: [] },
    expected: 12,
    note: "tag_name だけ: 点の数",
  },
  {
    id: "ser-touch-unit",
    calc: "series_after",
    input: { points: 12, interval_min: 10, days: 365, columns: ["unit"] },
    expected: 12,
    note: "unit は点ごとに1つ",
  },
  {
    id: "ser-touch-quality",
    calc: "series_after",
    input: { points: 12, interval_min: 10, days: 365, columns: ["quality"] },
    expected: 48,
    note: "12 × 4。日がたっても同じ",
  },
  {
    id: "ser-touch-mid-1",
    calc: "series_after",
    input: { points: 12, interval_min: 10, days: 1, columns: ["measurement_id"] },
    expected: 1728,
    note: "12 × 144",
  },
  {
    id: "ser-touch-mid-30",
    calc: "series_after",
    input: { points: 12, interval_min: 10, days: 30, columns: ["measurement_id"] },
    expected: 51840,
    note: "12 × 144 × 30",
  },
  {
    id: "ser-touch-mid-365",
    calc: "series_after",
    input: { points: 12, interval_min: 10, days: 365, columns: ["measurement_id", "quality"] },
    expected: 630720,
    note: "読んだ回ごとに1本。quality を足しても読んだ回の数のまま",
  },
  // ---- 7-6 確認: timestamp rounded to the minute, 300 points every 10 minutes
  {
    id: "ser-check-ts-1",
    calc: "series_after",
    input: { points: 300, interval_min: 10, days: 1, columns: ["timestamp"] },
    expected: 43200,
    note: "300 × 144",
  },
  {
    id: "ser-check-ts-365",
    calc: "series_after",
    input: { points: 300, interval_min: 10, days: 365, columns: ["timestamp"] },
    expected: 15768000,
    note: "300 × 144 × 365",
  },
  // ---- 7-6 確認: timestamp rounded to the date, 300 points
  {
    id: "ser-check-date-1",
    calc: "series_after",
    input: { points: 300, interval_min: 10, days: 1, columns: ["timestamp_date"] },
    expected: 300,
    note: "300 × 1日",
  },
  {
    id: "ser-check-date-30",
    calc: "series_after",
    input: { points: 300, interval_min: 10, days: 30, columns: ["timestamp_date"] },
    expected: 9000,
    note: "300 × 30日",
  },
  {
    id: "ser-check-date-365",
    calc: "series_after",
    input: { points: 300, interval_min: 10, days: 365, columns: ["timestamp_date"] },
    expected: 109500,
    note: "300 × 365日",
  },
  {
    id: "ser-check-date-quality-365",
    calc: "series_after",
    input: { points: 300, interval_min: 10, days: 365, columns: ["timestamp_date", "quality"] },
    expected: 438000,
    note: "300 × 4 × 365日",
  },
];
