import type { TestVector } from "./vectors";

/**
 * Test vectors of units 7-1 and 7-2 (tsdb.ts), spread into TEST_VECTORS. Worked by hand:
 * a read every 10 minutes from 00:00 gives 144 reads a day; the range [13:00, 14:00) holds
 * 13:00, 13:10, …, 13:50 (InfluxDB Flux range(): the stop is not included).
 */
export const THEME7_VECTORS: readonly TestVector[] = [
  {
    id: "tsdb-day-10min",
    calc: "day_records",
    input: { interval_min: 10 },
    expected: 144,
    note: "10分ごとに1日読むと 24 × 6 = 144件",
  },
  {
    id: "tsdb-day-5min-2pts",
    calc: "day_records",
    input: { points: 2, interval_min: 5 },
    expected: 576,
    note: "2点を5分ごとに1日読むと 2 × 288 = 576件",
  },
  {
    id: "tsdb-range-13-14-10min",
    calc: "range_count",
    input: { interval_min: 10, start: "13:00", stop: "14:00" },
    expected: 6,
    note: "13:00・13:10・13:20・13:30・13:40・13:50。14:00 は次の範囲",
  },
  {
    id: "tsdb-range-13-14-5min",
    calc: "range_count",
    input: { interval_min: 5, start: "13:00", stop: "14:00" },
    expected: 12,
    note: "5分ごとなら 13:00〜13:55 の12件",
  },
  {
    id: "tsdb-range-stop-excluded",
    calc: "range_count",
    input: { interval_min: 10, start: "13:50", stop: "14:00" },
    expected: 1,
    note: "13:50 は入り、14:00 ちょうどは入らない",
  },
  {
    id: "tsdb-range-whole-day",
    calc: "range_count",
    input: { interval_min: 10, start: "00:00", stop: "24:00" },
    expected: 144,
    note: "00:00〜24:00 は1日の読んだ回すべて",
  },
  {
    id: "tsdb-range-1min-10",
    calc: "range_count",
    input: { interval_min: 1, start: "13:00", stop: "13:10" },
    expected: 10,
    note: "1分ごとなら 13:00〜13:09 の10件",
  },
  {
    id: "tsdb-closed-13-14-10min",
    calc: "range_count_closed",
    input: { interval_min: 10, start: "13:00", stop: "14:00" },
    expected: 7,
    note: "両端を入れて数えると、14:00 ちょうども入って7件（予想の誤りの選択肢）",
  },
  {
    id: "tsdb-closed-13-14-5min",
    calc: "range_count_closed",
    input: { interval_min: 5, start: "13:00", stop: "14:00" },
    expected: 13,
    note: "5分ごとなら 13:00〜14:00 の両端を入れて13件",
  },
  {
    id: "tsdb-closed-1min-10",
    calc: "range_count_closed",
    input: { interval_min: 1, start: "13:00", stop: "13:10" },
    expected: 11,
    note: "1分ごとなら 13:00〜13:10 の両端を入れて11件",
  },
  {
    id: "tsdb-latest-13-14",
    calc: "latest_count",
    input: { interval_min: 10, start: "13:00", stop: "14:00" },
    expected: 0,
    note: "最新値の表は 23:50 の1件だけを持つので、13時台は0件",
  },
  {
    id: "tsdb-latest-23-24",
    calc: "latest_count",
    input: { interval_min: 10, start: "23:00", stop: "24:00" },
    expected: 1,
    note: "最後に読んだ 23:50 の1件は 23:00〜24:00 に入る",
  },
  {
    id: "series-two-points",
    calc: "day_series",
    input: {
      points: ["AHU-1.RA-T", "AHU-1.SA-T"],
      interval_min: 10,
      tags: ["tag_name", "site_id", "unit", "gateway_id"],
    },
    expected: 2,
    note: "点ごとに決まる列だけで分けると、系列は点の数",
  },
  {
    id: "series-measurement-id-tag",
    calc: "day_series",
    input: { points: ["AHU-1.RA-T", "AHU-1.SA-T"], interval_min: 10, tags: ["tag_name", "measurement_id"] },
    expected: 288,
    note: "1件ごとに違う measurement_id で分けると、1件ごとに系列ができる",
  },
  {
    id: "series-value-tag",
    calc: "series_count",
    input: {
      records: [
        { tag_name: "AHU-7.FAN-OL", value: true },
        { tag_name: "AHU-7.FAN-OL", value: false },
        { tag_name: "AHU-7.FAN-OL", value: true },
      ],
      tags: ["tag_name", "value"],
    },
    expected: 2,
    note: "value で分けると、1つの点が true と false の2系列になる（Prometheus: ラベルの値が変わると新しい系列）",
  },
  {
    id: "series-point-only",
    calc: "series_count",
    input: {
      records: [
        { tag_name: "AHU-7.FAN-OL", value: true },
        { tag_name: "AHU-7.FAN-OL", value: false },
      ],
      tags: ["tag_name"],
    },
    expected: 1,
    note: "tag_name だけで分ければ1系列",
  },
];
