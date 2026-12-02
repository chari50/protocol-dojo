/**
 * Calculations of units 6-3 (retry.ts) and 7-4 (retain.ts), registered in CALCS (calcs.ts) so
 * `computed:` and TEST_VECTORS are checked against the same functions the views use.
 */
import { aggregate, highest, hourSeenHighest, rowsPerYear, seenAt, TOUCH_PLAN, touchDay } from "./retain";
import {
  backoffSendsToDelivery,
  backoffTimes,
  fixedTimes,
  RETRY_HOWS,
  RETRY_SCENES,
  type RetryHow,
  type RetryScene,
  rejectedPile,
  retryRun,
} from "./retry";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}

function nums(input: CalcInput, key: string): number[] {
  const v = input[key];
  if (!Array.isArray(v) || !v.every((x) => typeof x === "number" && Number.isFinite(x)))
    throw new TypeError(`${key} は数値の配列で書いてください`);
  return v as number[];
}

function scene(input: CalcInput): RetryScene {
  const v = input.scene;
  if (!(RETRY_SCENES as readonly unknown[]).includes(v))
    throw new TypeError(`scene は ${RETRY_SCENES.join("・")}`);
  return v as RetryScene;
}

function how(input: CalcInput): RetryHow {
  const v = input.how;
  if (!(RETRY_HOWS as readonly unknown[]).includes(v)) throw new TypeError(`how は ${RETRY_HOWS.join("・")}`);
  return v as RetryHow;
}

export const RETRY_RETAIN_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 6-3: sends of one failing item in [0, window_s) with the widening wait (cap: false leaves the cap out). */
  retry_backoff_tries: (input) => backoffTimes(num(input, "window_s"), input.cap !== false).length,
  /** 6-3: sends counted up to the one that goes through at window_s (the 予想's other reading). */
  retry_backoff_to_delivery: (input) => backoffSendsToDelivery(num(input, "window_s"), input.cap !== false),
  /** 6-3: sends of one failing item in [0, window_s) every every_s seconds. */
  retry_fixed_tries: (input) => fixedTimes(num(input, "window_s"), num(input, "every_s")).length,
  /** 6-3: requests one item costs in the 触る's 30 minutes. */
  retry_run_requests: (input) => retryRun(scene(input), how(input)).requests,
  /** 6-3: when the item went through, s from the first send, or "none". */
  retry_run_delivered_s: (input) => retryRun(scene(input), how(input)).deliveredAt ?? "none",
  /** 6-3: items of one rejected point held in the outbox at its retention, sent again every retry_every_s. */
  retry_rejected_kept: (input) => rejectedPile(num(input, "interval_s"), num(input, "retry_every_s")).kept,
  /** 6-3: the requests per minute those items cost. */
  retry_rejected_per_min: (input) =>
    rejectedPile(num(input, "interval_s"), num(input, "retry_every_s")).perMinute,
  /** 7-4: the mean of some values, one decimal. */
  retain_mean: (input) => aggregate(nums(input, "values"), "mean"),
  /** 7-4: the highest value a graph of 13:00〜13:50 shows age_days later (raw raw_days, 1-hour means hour_days). */
  retain_hour_highest: (input) =>
    hourSeenHighest(
      nums(input, "values"),
      num(input, "age_days"),
      num(input, "raw_days"),
      num(input, "hour_days"),
    ),
  /** 7-4: the highest value the 触る's graph shows age_days later. */
  retain_touch_highest: (input) => highest(seenAt(touchDay(), TOUCH_PLAN, num(input, "age_days"))).value,
  /** 7-4: values the 触る's graph keeps of that day age_days later. */
  retain_touch_rows: (input) => seenAt(touchDay(), TOUCH_PLAN, num(input, "age_days")).length,
  /** 7-4: rows one point keeps in a year at one value per window_min minutes. */
  retain_rows_year: (input) => rowsPerYear(num(input, "window_min")),
};
