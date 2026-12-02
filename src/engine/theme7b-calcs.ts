/**
 * Calculations of units 7-5 (aggkind.ts) and 7-6 (serieskeys.ts), registered in CALCS (calcs.ts)
 * so `computed:` and TEST_VECTORS are checked against the same functions the views use.
 */
import { type AggKind, aggOf, lastOf, meanTimesHours, midpointOf, shareOf, sumOf } from "./aggkind";
import { addedSeries, type KeyColumn, maxSeries, readsInDays, seriesAfter } from "./serieskeys";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}
function nums(input: CalcInput, key: string): number[] {
  const v = input[key];
  if (!Array.isArray(v) || !v.every((x) => typeof x === "number"))
    throw new TypeError(`${key} は数の並びです`);
  return v as number[];
}
function kind(input: CalcInput): AggKind {
  const k = input.kind;
  if (k !== "mean" && k !== "max" && k !== "span") throw new TypeError("kind は mean・max・span");
  return k;
}
/** `columns`: ["quality", "unit", "measurement_id", …] as the 7-6 screens name them. */
function columns(input: CalcInput): KeyColumn[] {
  const v = input.columns;
  if (!Array.isArray(v)) throw new TypeError("columns は列の名前の並びです");
  return v.map((c) => {
    if (c === "quality") return { kinds: 4 };
    if (c === "unit" || c === "site_id" || c === "gateway_id") return { kinds: 1 };
    if (c === "measurement_id" || c === "timestamp") return { kinds: 1, perRead: true };
    if (c === "timestamp_date") return { kinds: 1, perDay: true };
    throw new TypeError(`列 ${String(c)} は数え方がありません`);
  });
}

export const THEME7B_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 7-5: one span's mean / highest / last − first. */
  agg_of: (input) => aggOf(nums(input, "values"), kind(input)),
  /** 7-5: the readings added up. */
  agg_sum: (input) => sumOf(nums(input, "values")),
  /** 7-5: the near miss, the mean of the first and the last readings. */
  agg_mid: (input) => midpointOf(nums(input, "values")),
  /** 7-5: the near miss, the last reading (the meter's number now). */
  agg_last: (input) => lastOf(nums(input, "values")),
  /** 7-5: the mean power × the hours, the rough energy used (4-7). */
  mean_times_hours: (input) => meanTimesHours(nums(input, "values"), num(input, "hours")),
  /** 7-5: an amount shared over equal parts (the mean of the parts). */
  share_of: (input) => shareOf(num(input, "total"), num(input, "parts")),
  /** 7-6: the most series, the counts multiplied. */
  max_series: (input) => maxSeries(nums(input, "factors")),
  /** 7-6: the near miss, the last count added instead of multiplied. */
  added_series: (input) => addedSeries(nums(input, "factors")),
  /** 7-6: reads of one point in some days. */
  reads_in: (input) => readsInDays(num(input, "interval_min"), num(input, "days")),
  /** 7-6: the most series after some days with tag_name and these columns. */
  series_after: (input) =>
    seriesAfter(num(input, "points"), num(input, "interval_min"), num(input, "days"), columns(input)),
};
