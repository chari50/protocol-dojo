/**
 * Calculations of units 6-4 (dedup.ts) and 7-3 (late.ts), registered in CALCS (calcs.ts) so
 * `computed:` and TEST_VECTORS are checked against the same functions the views use.
 */
import { CUTS, type Cut, deliveryRun, lastSeen, RECEIVERS, type Receiver } from "./dedup";
import { arrivedBy, hourReads, type LateScene, lateReads, meanOf, savedMean } from "./late";
import { minuteOf } from "./tsdb";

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

function cut(input: CalcInput): Cut {
  const v = input.cut;
  if (!CUTS.includes(v as Cut)) throw new TypeError(`cut は ${CUTS.join("・")} のどれかにしてください`);
  return v as Cut;
}

function receiver(input: CalcInput): Receiver {
  const v = input.receiver;
  if (!RECEIVERS.includes(v as Receiver))
    throw new TypeError(`receiver は ${RECEIVERS.join("・")} のどれかにしてください`);
  return v as Receiver;
}

function scene(input: CalcInput): LateScene {
  return {
    intervalMin: num(input, "interval_min"),
    hourMin: time(input, "hour"),
    cutFrom: time(input, "cut_from"),
    cutTo: time(input, "cut_to"),
  };
}

function values(input: CalcInput): number[] {
  const v = input.values;
  if (!Array.isArray(v) || !v.every((x) => typeof x === "number")) throw new TypeError("values は数の配列");
  return v as number[];
}

export const LATE_DUP_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 6-4: rows the cloud keeps for one item sent until a reply is seen. */
  dup_rows: (input) => deliveryRun(cut(input), receiver(input), num(input, "lost", 1)).rows,
  /** 6-4: requests that reached the API in that run. */
  dup_arrived: (input) => deliveryRun(cut(input), receiver(input), num(input, "lost", 1)).arrived,
  /** 6-4: attempts the gateway made. */
  dup_attempts: (input) => deliveryRun(cut(input), receiver(input), num(input, "lost", 1)).attempts.length,
  /** 6-4: the status code the gateway saw last. */
  dup_last_status: (input) => lastSeen(deliveryRun(cut(input), receiver(input), num(input, "lost", 1))),
  /** 7-3: reads of the hour. */
  late_hour_reads: (input) => hourReads(scene(input)).length,
  /** 7-3: reads of the hour that arrive after the line is back. */
  late_reads: (input) => lateReads(scene(input)).length,
  /** 7-3: reads of the hour that had reached the cloud by `at`. */
  late_arrived_by: (input) => arrivedBy(scene(input), time(input, "at")).length,
  /** 7-3: reads behind the hourly mean the table holds at `clock`, for a job at `offset_min` with `lookback_h`. */
  late_saved_count: (input) => {
    const m = savedMean(
      scene(input),
      { offsetMin: num(input, "offset_min"), lookbackH: num(input, "lookback_h", 1) },
      time(input, "clock"),
    );
    if (!m) throw new RangeError("まだ集計していません");
    return m.reads.length;
  },
  /** 7-3: the mean shown, one decimal. */
  late_mean: (input) => meanOf(values(input)),
};
