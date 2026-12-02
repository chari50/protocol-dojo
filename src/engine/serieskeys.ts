/**
 * Unit 7-6: how many series the columns that tell series apart make, and whether that number
 * stops growing. Each column multiplies the series of a point by the number of values it can
 * take for that point: a column fixed for a point (unit, site_id, tag_name) by 1, a column with a
 * few values (quality: good・uncertain・bad・comm_error) by that few. A column whose value is new
 * on every read (measurement_id, timestamp) makes every read its own series, so the number grows
 * with every read and never stops (Prometheus data model: a change of any label's value makes a
 * new time series).
 *
 * Product fact (facility-point-gateway): json_v1 gives every item a measurement_id made from
 * gateway_id|tag_name|timestamp-second (model.py idempotency_key) and the read's timestamp; its own
 * /metrics renders failing points as a count, never one series per tag (metrics.py).
 */
import { DAY_MIN } from "./tsdb";

/** The values quality can take (facility-point-gateway model.py Quality). */
export const QUALITY_VALUES = ["good", "uncertain", "bad", "comm_error"] as const;

/** The most series: the product of the counts (groups × points × values per column). */
export function maxSeries(factors: readonly number[]): number {
  if (!factors.length || !factors.every((f) => Number.isInteger(f) && f >= 1))
    throw new RangeError("掛ける数は1以上の整数にしてください");
  return factors.reduce((a, b) => a * b, 1);
}

/** A near miss: the counts added instead of multiplied for the last column. */
export function addedSeries(factors: readonly number[]): number {
  const head = factors.slice(0, -1);
  const last = factors.at(-1);
  if (last === undefined) throw new RangeError("掛ける数がありません");
  return maxSeries(head.length ? head : [1]) + last;
}

/** Reads of one point in `days` days, read every `intervalMin` minutes from 00:00. */
export function readsInDays(intervalMin: number, days: number): number {
  if (!Number.isInteger(intervalMin) || intervalMin <= 0 || DAY_MIN % intervalMin !== 0)
    throw new RangeError(`読む間隔 ${intervalMin} 分は、1日（1440分）を割り切れる正の整数にしてください`);
  if (!Number.isInteger(days) || days < 1) throw new RangeError("日数は1以上の整数にしてください");
  return (DAY_MIN / intervalMin) * days;
}

export interface KeyColumn {
  /** Values the column can take for one point; ignored when `perRead`. */
  kinds: number;
  /** The value is new on every read (measurement_id, timestamp). */
  perRead?: boolean;
  /** The value is new every day (timestamp rounded to the date): one more series per day. */
  perDay?: boolean;
}

/**
 * The most series after `days` days for `points` points read every `intervalMin` minutes, with
 * tag_name and these extra columns telling series apart. With a per-read column every read is
 * its own series (each read has one value of every other column), so the count is the reads.
 * With a per-day column (timestamp rounded to the date) each day makes a new set of series, so
 * the count is points × the kinds of every column × the days. Otherwise it is points × the kinds
 * of every column, whatever the days.
 */
export function seriesAfter(
  points: number,
  intervalMin: number,
  days: number,
  columns: readonly KeyColumn[],
): number {
  if (!Number.isInteger(points) || points < 1) throw new RangeError("点の数は1以上の整数にしてください");
  if (columns.some((c) => c.perRead)) return points * readsInDays(intervalMin, days);
  readsInDays(intervalMin, days);
  const perDay = columns.some((c) => c.perDay) ? days : 1;
  return maxSeries([points, ...columns.map((c) => c.kinds), perDay]);
}
