/**
 * Unit 6-7: what reaches the MQTT server when the line drops. GW-1 reads once a minute from minute
 * 0 and publishes each value at once, at a delivery level 0・1・2 it chooses per publish:
 * - level 0 sends and forgets;
 * - level 1 keeps the value until the server's acknowledgement comes, and sends it again after
 *   reconnecting (as a continuation of the same session) when none came; the server takes a
 *   re-sent value whose acknowledgement was lost as a new one, so it can arrive twice;
 * - level 2 also sends again, but the server knows the packet it already has and does not pass it
 *   on a second time.
 * Values read while the line is down are dropped (the gateway of the scene has no outbox): no
 * level stores a value that has not been published yet. The rules are the field model of the unit
 * (kind: field); the OASIS MQTT 5.0 text of §4.3・§4.4 was not read in full.
 */

export const DELIVERY_LEVELS = [0, 1, 2] as const;
export type DeliveryLevel = (typeof DELIVERY_LEVELS)[number];

/** Where the line drops right after a publish: before it reaches the server, or after (before the acknowledgement is back). */
export const CUT_POINTS = ["before", "after"] as const;
export type CutPoint = (typeof CUT_POINTS)[number];

export interface Outage {
  /** The minute (from 0) whose publish left just before the line dropped; it never reached the server. */
  cutAfter: number;
  /** When the line is back (minutes from 0, between two reads). */
  backAt: number;
}

function checkOutage(reads: number, o: Outage): void {
  if (!Number.isInteger(reads) || reads < 1) throw new RangeError("読む回数は1以上の整数");
  if (!Number.isInteger(o.cutAfter) || o.cutAfter < 0 || o.cutAfter >= reads)
    throw new RangeError("切れる直前の publish は、読んだ回のどれか");
  if (!(o.backAt > o.cutAfter) || Number.isInteger(o.backAt))
    throw new RangeError("つなぎ直す時刻は、切れたあとの、読む時刻と重ならない時刻");
}

/** Minutes of the reads made while the line was down (after the cut, before it was back). */
export function readsWhileDown(reads: number, o: Outage): number[] {
  checkOutage(reads, o);
  const out: number[] = [];
  for (let t = o.cutAfter + 1; t < reads && t < o.backAt; t++) out.push(t);
  return out;
}

/** Whether the publish lost on the way is sent again after reconnecting. */
export function resends(level: DeliveryLevel): boolean {
  return level >= 1;
}

/** Distinct values (by read time) that reach the MQTT server out of `reads` reads. */
export function valuesDelivered(reads: number, level: DeliveryLevel, o: Outage): number {
  const down = readsWhileDown(reads, o).length;
  return reads - down - (resends(level) ? 0 : 1);
}

/**
 * 触る: how many times the subscribed app gets the one value published right before the cut.
 * "before": the publish never reached the server; "after": the server got it (and passed it on),
 * but the acknowledgement did not come back (level 0 has none).
 */
export function copiesDelivered(level: DeliveryLevel, cut: CutPoint): number {
  if (cut === "before") return resends(level) ? 1 : 0;
  return level === 1 ? 2 : 1;
}
