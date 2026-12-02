/**
 * Unit 7-4 「古い値を残す期間と細かさ」: how long a time-series DB keeps values, and how coarse.
 *
 * - InfluxDB v2 「Downsample data with InfluxDB」: a task "downsamples data by aggregating data within
 *   windows of time" (aggregateWindow(fn: mean, every: 1h) in the example) and stores the aggregate in
 *   another bucket, "to reduce the overall disk usage".
 * - InfluxDB v2 「Data retention in InfluxDB」: points older than a bucket's retention period are
 *   eligible for deletion (the service deletes whole shard groups, every 30 minutes by default).
 *
 * A retention plan is a list of tiers, finest first: raw reads kept `keepDays`, then 1-hour
 * aggregates, then 1-day aggregates. A graph of a day `ageDays` ago draws the finest tier still
 * kept: the first with ageDays < keepDays. Windows start at 00:00 and leave their end out, as
 * aggregateWindow does. Values are ℃ with one decimal; means are rounded to one decimal.
 */
import { DAY_MIN, dayReadMinutes, sampleTemp } from "./tsdb";

export interface TimedValue {
  /** Minute of the day the value was read. */
  minute: number;
  value: number;
}

export type AggFn = "mean" | "max" | "first";

const round1 = (v: number) => Math.round(v * 10) / 10;

/** One window's aggregate. */
export function aggregate(values: readonly number[], fn: AggFn): number {
  if (!values.length) throw new RangeError("値がありません");
  if (fn === "max") return Math.max(...values);
  if (fn === "first") return values[0] as number;
  return round1(values.reduce((a, b) => a + b, 0) / values.length);
}

/** Readings aggregated into windows of `windowMin` minutes from 00:00 ([start, start + window)). */
export function downsample(readings: readonly TimedValue[], windowMin: number, fn: AggFn): TimedValue[] {
  if (!(Number.isInteger(windowMin) && windowMin > 0 && DAY_MIN % windowMin === 0))
    throw new RangeError(`窓 ${windowMin} 分は、1日を割り切れる正の整数にしてください`);
  const byStart = new Map<number, number[]>();
  for (const r of readings) {
    const start = Math.floor(r.minute / windowMin) * windowMin;
    const list = byStart.get(start) ?? [];
    list.push(r.value);
    byStart.set(start, list);
  }
  return [...byStart.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([minute, values]) => ({ minute, value: aggregate(values, fn) }));
}

export interface Tier {
  /** Window in minutes; the read interval for the raw tier. */
  windowMin: number;
  /** Days this tier is kept (Infinity: kept). */
  keepDays: number;
  /** The raw reads (not aggregated). */
  raw?: boolean;
}

/** The retention plan of the 触る: raw 30 days, 1-hour means 1 year, 1-day means kept. */
export const TOUCH_PLAN: readonly Tier[] = [
  { windowMin: 10, keepDays: 30, raw: true },
  { windowMin: 60, keepDays: 365 },
  { windowMin: DAY_MIN, keepDays: Number.POSITIVE_INFINITY },
];

/** The tier a graph of a day `ageDays` ago draws: the finest still kept, or null. */
export function tierAt(plan: readonly Tier[], ageDays: number): Tier | null {
  if (!(ageDays >= 0)) throw new RangeError("ageDays must be ≥ 0");
  return plan.find((t) => ageDays < t.keepDays) ?? null;
}

/** What a graph of that day shows `ageDays` later: the kept readings of the tier, mean-aggregated. */
export function seenAt(
  readings: readonly TimedValue[],
  plan: readonly Tier[],
  ageDays: number,
): TimedValue[] {
  const tier = tierAt(plan, ageDays);
  if (!tier) return [];
  return tier.raw ? [...readings] : downsample(readings, tier.windowMin, "mean");
}

/** The highest value a graph shows, with its minute. */
export function highest(readings: readonly TimedValue[]): TimedValue {
  if (!readings.length) throw new RangeError("値がありません");
  return readings.reduce((a, b) => (b.value > a.value ? b : a));
}

/** Rows one point keeps in a year at one value per `windowMin` minutes. */
export function rowsPerYear(windowMin: number): number {
  if (!(windowMin > 0 && DAY_MIN % windowMin === 0)) throw new RangeError(`窓 ${windowMin} 分`);
  return (365 * DAY_MIN) / windowMin;
}

/** The 触る's day: AHU-1.RA-T read every 10 minutes, with one short peak at 15:30. */
export const TOUCH_PEAK = { minute: 15 * 60 + 30, value: 27.9 } as const;
export const TOUCH_INTERVAL_MIN = 10;

export function touchDay(): TimedValue[] {
  return dayReadMinutes(TOUCH_INTERVAL_MIN).map((minute) => ({
    minute,
    value: minute === TOUCH_PEAK.minute ? TOUCH_PEAK.value : sampleTemp(minute),
  }));
}

/**
 * The 予想: six reads of one hour (13:00〜13:50), a 2-tier plan (raw `rawDays`, 1-hour means
 * `hourDays`), and the highest value a graph of that hour shows `ageDays` later.
 */
export function hourSeenHighest(
  values: readonly number[],
  ageDays: number,
  rawDays: number,
  hourDays: number,
): number {
  const readings = values.map((value, i) => ({ minute: 13 * 60 + 10 * i, value }));
  const plan: Tier[] = [
    { windowMin: 10, keepDays: rawDays, raw: true },
    { windowMin: 60, keepDays: hourDays },
  ];
  const seen = seenAt(readings, plan, ageDays);
  if (!seen.length) throw new RangeError("その日の値は残っていません");
  return highest(seen).value;
}
