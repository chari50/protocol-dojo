/**
 * Units 5-4 「どこで切れたかと届く値」 and 5-7 「ありえない値と急な飛び」: what facility-point-gateway sends when a
 * line drops somewhere on the way, and how its value checks mark a sample.
 *
 * - The checks follow src/gateway/valuecheck.py (ValueChecker.check): only a read that returned a
 *   value is checked; a failed read neither clears nor resets anything. Out of range
 *   (valid_min / valid_max) is looked at first, then the sudden jump: |value − previous read| >
 *   max_step, where the previous read is the last read with a value, flagged or not. stuck_after_s
 *   flags a value that has stayed exactly the same for at least that many seconds (`>=`), counted
 *   from the read where that value first appeared.
 * - A flagged sample is still sent, with its quality lowered from good to uncertain
 *   (valuecheck.downgraded, runner.py). A failed read is value null with quality comm_error
 *   (mapping.py _quality_for / to_measurement), sent while send_comm_error_quality is true
 *   (its default).
 */

export type Suspect = "out_of_range" | "sudden_jump" | "stuck";
export type SentQuality = "good" | "uncertain" | "comm_error";

/** The check columns of a points.csv row; null or absent = no check. */
export interface ValueRules {
  validMin?: number | null;
  validMax?: number | null;
  maxStep?: number | null;
  stuckAfterS?: number | null;
}

/** One read: when (s) and its value; null means the read failed (no answer). */
export interface TimedRead {
  t: number;
  value: number | null;
}

const set = (x: number | null | undefined): x is number => typeof x === "number";

/** The first failed check of each read, or null (ValueChecker.check, one call per read). */
export function checkSeries(reads: readonly TimedRead[], rules: ValueRules): (Suspect | null)[] {
  const any = [rules.validMin, rules.validMax, rules.maxStep, rules.stuckAfterS].some(set);
  let last: number | null = null;
  let since = 0;
  return reads.map((r) => {
    if (!any || r.value === null) return null;
    const v = r.value;
    const prev = last;
    const same = prev !== null && prev === v;
    if (!same) since = r.t;
    last = v;
    if (set(rules.validMin) && v < rules.validMin) return "out_of_range";
    if (set(rules.validMax) && v > rules.validMax) return "out_of_range";
    if (set(rules.maxStep) && prev !== null && Math.abs(v - prev) > rules.maxStep) return "sudden_jump";
    if (set(rules.stuckAfterS) && same && r.t - since >= rules.stuckAfterS) return "stuck";
    return null;
  });
}

/** One item as sent: value (null when the read failed) and its quality. */
export interface SentRead {
  t: number;
  value: number | null;
  quality: SentQuality;
}

/** The items the gateway sends for these reads under these rules. */
export function sendChecked(reads: readonly TimedRead[], rules: ValueRules): SentRead[] {
  const flags = checkSeries(reads, rules);
  return reads.map((r, i) => ({
    t: r.t,
    value: r.value,
    quality: r.value === null ? "comm_error" : flags[i] ? "uncertain" : "good",
  }));
}

/** Reads one every `intervalS` seconds from 0, all answered. */
export function everyRead(values: readonly number[], intervalS: number): TimedRead[] {
  if (!values.every((v) => Number.isFinite(v))) throw new RangeError("values must be numbers");
  if (!(intervalS > 0)) throw new RangeError(`not an interval: ${intervalS}`);
  return values.map((value, i) => ({ t: i * intervalS, value }));
}

// ---------------------------------------------------------------- 5-4: where the line drops

/** none; gw: the LAN between the gateway and the panel; behind: the line from the panel on. */
export const LINE_CUTS = ["none", "gw", "behind"] as const;
export type LineCut = (typeof LINE_CUTS)[number];

/**
 * The panel collects a value over its own line and answers the gateway from its register. LineCut
 * from read `cutFrom`: `gw` — the gateway gets no answer; `behind` — the panel keeps answering
 * with the last value it collected (values[cutFrom − 1]).
 */
export function panelReads(
  values: readonly number[],
  cutFrom: number,
  cut: LineCut,
  intervalS: number,
): TimedRead[] {
  if (!Number.isInteger(cutFrom) || cutFrom < 1 || cutFrom >= values.length)
    throw new RangeError(`not a cut: ${cutFrom}`);
  const held = values[cutFrom - 1] as number;
  return everyRead(values, intervalS).map((r, i) =>
    i < cutFrom || cut === "none" ? r : { t: r.t, value: cut === "gw" ? null : held },
  );
}

/** What the gateway sends for the panel's reads; stuckAfterS null = no stuck check. */
export function staleRun(
  values: readonly number[],
  cutFrom: number,
  cut: LineCut,
  intervalS: number,
  stuckAfterS: number | null,
): SentRead[] {
  return sendChecked(panelReads(values, cutFrom, cut, intervalS), { stuckAfterS });
}

/** The quality of every read after the cut, when it is the same for all (no checks). */
export function qualityAfterCut(cut: Exclude<LineCut, "none">): SentQuality {
  const run = staleRun([1, 2, 3], 1, cut, 60, null);
  return (run[2] as SentRead).quality;
}

/** Counts of each quality among the reads from `from` on. */
export function qualityCounts(items: readonly SentRead[], from = 0): Record<SentQuality, number> {
  const out: Record<SentQuality, number> = { good: 0, uncertain: 0, comm_error: 0 };
  for (const it of items.slice(from)) out[it.quality] += 1;
  return out;
}

/**
 * The design 5-4's 確認 warns about: a failed read is sent as the last value read, quality good
 * and the time of this read. Every read after the first good one then looks like a good read.
 */
export function holdLastAsGood(reads: readonly TimedRead[]): SentRead[] {
  let last: number | null = null;
  return reads.map((r) => {
    if (r.value !== null) last = r.value;
    return {
      t: r.t,
      value: r.value ?? last,
      quality: r.value === null && last === null ? "comm_error" : "good",
    };
  });
}

// ---------------------------------------------------------------- 5-7: marked or dropped

/** How many reads are sent as uncertain (every read answered, one a minute). */
export function uncertainCount(values: readonly number[], rules: ValueRules): number {
  return sendChecked(everyRead(values, 60), rules).filter((s) => s.quality === "uncertain").length;
}

/**
 * The misreading of max_step 5-7's 予想 catches: each read compared with the last read that
 * passed, not with the read just before. Counts the reads that reading would flag.
 */
export function baselineMisreadCount(values: readonly number[], rules: ValueRules): number {
  let base: number | null = null;
  let n = 0;
  for (const v of values) {
    const out =
      (set(rules.validMin) && v < rules.validMin) ||
      (set(rules.validMax) && v > rules.validMax) ||
      (set(rules.maxStep) && base !== null && Math.abs(v - base) > rules.maxStep);
    if (out) n += 1;
    else base = v;
  }
  return n;
}

/** The design 5-7's 確認 warns about: reads that fail a check are not sent at all (null here). */
export function dropFlagged(values: readonly number[], rules: ValueRules): (number | null)[] {
  const flags = checkSeries(everyRead(values, 60), rules);
  return values.map((v, i) => (flags[i] ? null : v));
}

/** Items that reach the cloud: marked keeps every read; drop leaves the flagged ones out. */
export function arrivedCount(values: readonly number[], rules: ValueRules, how: "mark" | "drop"): number {
  return how === "mark" ? values.length : dropFlagged(values, rules).filter((v) => v !== null).length;
}
