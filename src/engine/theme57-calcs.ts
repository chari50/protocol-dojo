/**
 * Calculations of units 5-4 and 5-7 (valuecheck.ts), registered in CALCS (calcs.ts) so `computed:`
 * and TEST_VECTORS are checked against the same functions the views use.
 */
import {
  arrivedCount,
  baselineMisreadCount,
  checkSeries,
  everyRead,
  holdLastAsGood,
  LINE_CUTS,
  type LineCut,
  qualityAfterCut,
  qualityCounts,
  staleRun,
  uncertainCount,
  type ValueRules,
} from "./valuecheck";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}

function opt(input: CalcInput, key: string): number | null {
  return input[key] === undefined || input[key] === null ? null : num(input, key);
}

function nums(input: CalcInput, key: string): number[] {
  const v = input[key];
  if (!Array.isArray(v) || !v.every((x) => typeof x === "number" && Number.isFinite(x)))
    throw new TypeError(`${key} は数値の配列で書いてください`);
  return v as number[];
}

function cut(input: CalcInput): LineCut {
  const v = input.cut;
  if (!(LINE_CUTS as readonly unknown[]).includes(v)) throw new TypeError(`cut は ${LINE_CUTS.join("・")}`);
  return v as LineCut;
}

function rules(input: CalcInput): ValueRules {
  return {
    validMin: opt(input, "valid_min"),
    validMax: opt(input, "valid_max"),
    maxStep: opt(input, "max_step"),
    stuckAfterS: opt(input, "stuck_after_s"),
  };
}

function run(input: CalcInput) {
  return staleRun(
    nums(input, "values"),
    num(input, "cut_from"),
    cut(input),
    num(input, "interval_s"),
    opt(input, "stuck_after_s"),
  );
}

export const THEME57_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 5-4: the quality of the reads after a cut (gw or behind), with no checks. */
  stale_quality: (input) => {
    const c = cut(input);
    if (c === "none") throw new TypeError("cut は gw か behind");
    return qualityAfterCut(c);
  },
  /** 5-4: the quality of read `index` of the panel's run. */
  stale_run_quality: (input) => run(input)[num(input, "index")]?.quality ?? "none",
  /** 5-4: the value of read `index` of the panel's run ("null" when the read failed). */
  stale_run_value: (input) => {
    const it = run(input)[num(input, "index")];
    if (!it) throw new RangeError("index");
    return it.value === null ? "null" : it.value;
  },
  /** 5-4: reads from cut_from on sent with quality `quality`. */
  stale_run_count: (input) => {
    const q = input.quality;
    if (q !== "good" && q !== "uncertain" && q !== "comm_error") throw new TypeError("quality");
    return qualityCounts(run(input), num(input, "cut_from"))[q];
  },
  /** 5-4 確認: failed reads (null) the hold-last-as-good design sends as good, with a value. */
  hold_good_count: (input) => {
    const v = input.values;
    if (!Array.isArray(v) || !v.every((x) => x === null || (typeof x === "number" && Number.isFinite(x))))
      throw new TypeError("values は数値か null の配列で書いてください");
    const reads = (v as (number | null)[]).map((value, i) => ({ t: i * num(input, "interval_s"), value }));
    return holdLastAsGood(reads).filter((s, i) => reads[i]?.value === null && s.quality === "good").length;
  },
  /** 5-7: reads (one a minute) sent as uncertain under the check columns. */
  vc_uncertain: (input) => uncertainCount(nums(input, "values"), rules(input)),
  /** 5-7: reads flagged if each were compared with the last read that passed (the misreading). */
  vc_baseline_misread: (input) => baselineMisreadCount(nums(input, "values"), rules(input)),
  /** 5-7: the first failed check of read `index`, or "none". */
  vc_flag: (input) =>
    checkSeries(everyRead(nums(input, "values"), num(input, "interval_s")), rules(input))[
      num(input, "index")
    ] ?? "none",
  /** 5-7: items that reach the cloud when flagged reads are marked or dropped. */
  vc_arrived: (input) => {
    const how = input.how;
    if (how !== "mark" && how !== "drop") throw new TypeError("how は mark か drop");
    return arrivedCount(nums(input, "values"), rules(input), how);
  },
};
