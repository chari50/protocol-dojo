/**
 * Calculations of units 7-1 and 7-2 (tsdb.ts), registered in CALCS (calcs.ts) so `computed:`
 * and TEST_VECTORS are checked against the same functions the views use.
 */
import {
  closedRangeCount,
  type DbRecord,
  dayRecords,
  latestTableCount,
  minuteOf,
  rangeCount,
  sampleDayRecords,
  seriesCount,
} from "./tsdb";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string, fallback?: number): number {
  const v = input[key];
  if (v === undefined && fallback !== undefined) return fallback;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}

function time(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "string") throw new TypeError(`${key} は "13:00" の形で書いてください`);
  return minuteOf(v);
}

function strings(input: CalcInput, key: string): string[] {
  const v = input[key];
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string"))
    throw new TypeError(`${key} は文字列の配列で書いてください`);
  return v as string[];
}

function records(input: CalcInput): DbRecord[] {
  const v = input.records;
  if (!Array.isArray(v) || !v.every((r) => r && typeof r === "object" && !Array.isArray(r)))
    throw new TypeError("records は {列: 値} の配列で書いてください");
  return v as DbRecord[];
}

export const THEME7_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 7-1: records kept in one day (one per read). */
  day_records: (input) => dayRecords(num(input, "points", 1), num(input, "interval_min")),
  /** 7-1: records a range query [start, stop) returns from a day of reads. */
  range_count: (input) =>
    rangeCount(
      num(input, "points", 1),
      num(input, "interval_min"),
      time(input, "start"),
      time(input, "stop"),
    ),
  /** 7-1: the same range counted with both ends in, [start, stop] (the 予想's wrong option). */
  range_count_closed: (input) =>
    closedRangeCount(
      num(input, "points", 1),
      num(input, "interval_min"),
      time(input, "start"),
      time(input, "stop"),
    ),
  /** 7-1: the same range on a latest-value table (one entry per point, the day's last read). */
  latest_count: (input) =>
    latestTableCount(
      num(input, "points", 1),
      num(input, "interval_min"),
      time(input, "start"),
      time(input, "stop"),
    ),
  /** 7-2: series in the given records for the given tag columns. */
  series_count: (input) => seriesCount(records(input), strings(input, "tags")),
  /** 7-2: series in a day of sample records of the given points (tag names, ℃). */
  day_series: (input) =>
    seriesCount(
      sampleDayRecords(
        strings(input, "points").map((tag_name) => ({ tag_name, unit: "℃" })),
        num(input, "interval_min"),
      ),
      strings(input, "tags"),
    ),
};
