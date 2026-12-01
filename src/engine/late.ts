import { inRange, rangeMinutes } from "./tsdb";

/**
 * Unit 7-3 「遅れて届いた点」: values that wait in the outbox while the line to the cloud is down
 * arrive after it comes back. The DB puts them at their read time (gateway_ts, as 7-1), but an
 * hourly mean that a job already computed and saved does not change by itself.
 *
 * - A value read while the line is down, [cutFrom, cutTo), reaches the cloud when the line is
 *   back (cutTo; the outbox sends oldest first, facility-point-gateway's store.py claim_due
 *   ORDER BY id). A value read while the line is up reaches it at once.
 * - The job runs every hour at `offsetMin` past the hour (InfluxDB task option offset: "Delays
 *   the execution of the task but preserves the original time range"). Each run computes the
 *   hour that just ended, and with a look-back of L hours also the L − 1 hours before it
 *   again (InfluxDB 「Handle late arriving data」: a late window, "the longest amount of time
 *   you're willing to wait for late arriving data").
 * - What a run saves for an hour is the mean of the values of that hour that had reached the
 *   cloud at the run; a later run of the same hour replaces it.
 *
 * Times are minutes from the start of the day (0〜1440).
 */

/** When a value read at `readMin` reaches the cloud, with the line down in [cutFrom, cutTo). */
export function arrivalMinute(readMin: number, cutFrom: number, cutTo: number): number {
  if (!(cutFrom < cutTo))
    throw new RangeError(`切れた始め ${cutFrom} は戻った時刻 ${cutTo} より前にしてください`);
  return inRange(readMin, cutFrom, cutTo) ? cutTo : readMin;
}

export interface LateScene {
  /** Read interval, minutes. */
  intervalMin: number;
  /** Start of the hour asked about (e.g. 780 for 13時台). */
  hourMin: number;
  /** The line is down in [cutFrom, cutTo). */
  cutFrom: number;
  cutTo: number;
}

/** The reads of the hour [hourMin, hourMin + 60). */
export const hourReads = (s: LateScene): number[] => rangeMinutes(s.intervalMin, s.hourMin, s.hourMin + 60);

/** The reads of the hour that had reached the cloud by `atMin`. */
export function arrivedBy(s: LateScene, atMin: number): number[] {
  return hourReads(s).filter((m) => arrivalMinute(m, s.cutFrom, s.cutTo) <= atMin);
}

/** The reads of the hour that arrive late: after the line is back. */
export const lateReads = (s: LateScene): number[] =>
  hourReads(s).filter((m) => arrivalMinute(m, s.cutFrom, s.cutTo) > m);

export interface Job {
  /** Minutes past the hour the job runs. */
  offsetMin: number;
  /** Hours each run computes: 1 = only the hour that just ended. */
  lookbackH: number;
}

/** The runs of the job that compute the hour starting at `hourMin`. */
export function runsFor(hourMin: number, job: Job): number[] {
  if (!Number.isInteger(job.offsetMin) || job.offsetMin < 0 || job.offsetMin >= 60)
    throw new RangeError(`集計の時刻 毎時${job.offsetMin}分`);
  if (!Number.isInteger(job.lookbackH) || job.lookbackH < 1 || job.lookbackH > 24)
    throw new RangeError(`さかのぼる時間 ${job.lookbackH}`);
  const first = hourMin + 60 + job.offsetMin;
  return Array.from({ length: job.lookbackH }, (_, j) => first + j * 60);
}

export interface SavedMean {
  /** The run whose result is saved now. */
  computedAt: number;
  /** The reads the saved mean was made from. */
  reads: number[];
}

/** What the hourly table holds for the hour at `clockMin`, or null before the first run. */
export function savedMean(s: LateScene, job: Job, clockMin: number): SavedMean | null {
  const done = runsFor(s.hourMin, job).filter((r) => r <= clockMin);
  const last = done[done.length - 1];
  if (last === undefined) return null;
  return { computedAt: last, reads: arrivedBy(s, last) };
}

/** The mean of the values, to one decimal (what the table shows). */
export function meanOf(values: readonly number[]): number {
  if (values.length === 0) throw new RangeError("平均を出す値がありません");
  const sum = values.reduce((a, b) => a + b, 0);
  return Math.round((sum / values.length) * 10) / 10;
}
