/**
 * Unit 5-6: a gateway stamps every read with its own clock (gateway_ts). facility-point-gateway's
 * json_v1 `timestamp` is the read time taken from the host's wall clock (mapping.py:
 * `source_ts=result.read_at`; opcua/interface.py: read_at is always the gateway's clock), so a
 * clock that runs `offsetMin` ahead stamps every read `offsetMin` later than the true time. Times
 * are minutes since midnight; a negative offset is a clock that is behind.
 */

/** The gateway_ts (minutes) a read at true time `realMin` gets from a clock `offsetMin` off. */
export function stampedMin(realMin: number, offsetMin: number): number {
  if (!Number.isInteger(realMin) || !Number.isInteger(offsetMin)) throw new RangeError("分は整数");
  return realMin + offsetMin;
}

export interface ClockedRead {
  /** True time of the read (minutes since midnight). */
  realMin: number;
  /** How far the reading gateway's clock is off (minutes, + = ahead). */
  offsetMin: number;
}

/**
 * How many minutes after A read B appears in the DB (sorted by gateway_ts). Negative: B appears
 * before A.
 */
export function apparentGapMin(a: ClockedRead, b: ClockedRead): number {
  return stampedMin(b.realMin, b.offsetMin) - stampedMin(a.realMin, a.offsetMin);
}

/**
 * Rows in the DB order: by gateway_ts; reads with the same gateway_ts keep their given order
 * (a stable sort, as the DB has no other key to sort by on the screen).
 */
export function dbOrder<T extends ClockedRead>(rows: readonly T[]): T[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort(
      (x, y) => stampedMin(x.r.realMin, x.r.offsetMin) - stampedMin(y.r.realMin, y.r.offsetMin) || x.i - y.i,
    )
    .map((x) => x.r);
}

/**
 * gateway_ts − received_ts in minutes when the item is sent at once and arrives `delayMin` later
 * (the cloud's clock is right). A clock ahead stamps reads later than the cloud received them.
 */
export function stampMinusReceivedMin(offsetMin: number, delayMin = 0): number {
  return offsetMin - delayMin;
}

export interface WindowReads {
  /** Reads whose gateway_ts is in [fromMin, toMin). */
  count: number;
  /** True time of the first and last of them. */
  firstReal: number;
  lastReal: number;
}

/**
 * A gateway reads every `intervalMin` on the true clock's whole minutes (0, interval, …) and the
 * DB keeps the reads whose gateway_ts is from `fromMin` up to, not including, `toMin`.
 */
export function windowReads(fromMin: number, toMin: number, offsetMin: number, intervalMin = 1): WindowReads {
  if (!(intervalMin > 0) || !Number.isInteger(intervalMin)) throw new RangeError("間隔は正の整数");
  if (toMin <= fromMin) throw new RangeError("区間");
  const reals: number[] = [];
  const startReal = Math.ceil((fromMin - offsetMin) / intervalMin) * intervalMin;
  for (let r = startReal; stampedMin(r, offsetMin) < toMin; r += intervalMin)
    if (stampedMin(r, offsetMin) >= fromMin) reals.push(r);
  if (reals.length === 0) throw new RangeError("区間に読んだ回がない");
  return { count: reals.length, firstReal: reals[0] as number, lastReal: reals.at(-1) as number };
}
