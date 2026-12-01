/**
 * Unit 6-4 「返事が来ないまま送り直す」: what one item leaves in the cloud when a send is cut and
 * the gateway sends it again. Mirrors facility-point-gateway:
 *
 * - src/gateway/output/sender.py: a request that gets no reply within api.timeout_s (default 10 s,
 *   src/gateway/config/models.py ApiConfig) raises httpx.TimeoutException and is a RETRY, the same
 *   as a request that never left; the outbox keeps the row (src/gateway/buffer/drain.py) and sends
 *   the same payload again with the same Idempotency-Key header (measurement_id).
 * - classify_response: 2xx and 409 are delivered, so the row is removed after either.
 * - The gateway cannot tell a request cut on the way (never stored) from a reply cut on the way
 *   back (already stored): both are "no reply".
 *
 * The receiver decides what a second copy does:
 * - "append": a table that adds every request it gets as a row (no key looked at).
 * - "key": a receiver that remembers measurement_id and answers 409 to a known one, adding nothing
 *   (the product's README: "409 | Duplicate (idempotency key already known) → treated as success").
 * - "series": a time-series DB that keeps one point per series and time; writing the same point
 *   again overwrites it with the new value (InfluxDB v2 「Handle duplicate data points」). It
 *   answers a write with 204, a 2xx the product treats as delivered.
 */

/** Where the line breaks during an attempt. */
export type Cut = "none" | "request" | "reply";
export const CUTS: readonly Cut[] = ["none", "request", "reply"];

/** What the cloud does with each request that reaches it. */
export type Receiver = "append" | "key" | "series";
export const RECEIVERS: readonly Receiver[] = ["append", "key", "series"];

/** The product's default wait for the API's reply, s (api.timeout_s). */
export const API_TIMEOUT_S = 10;

/** One attempt as it happened. */
export interface Attempt {
  /** The request reached the API. */
  reached: boolean;
  /** The API's status code, or null when it never answered. */
  status: number | null;
  /** The status code the gateway saw, or null when no reply came back. */
  seen: number | null;
  /** The attempt added a row (or a new point) in the cloud. */
  added: boolean;
}

export interface DeliveryRun {
  attempts: Attempt[];
  /** Requests that reached the API. */
  arrived: number;
  /** Rows (points) the cloud keeps for this one item after the run. */
  rows: number;
}

/**
 * Send one item until the gateway sees a reply. The first `lost` attempts are cut at `cut`
 * (with cut "none" nothing is cut and one attempt is made); the next attempt goes through.
 */
export function deliveryRun(cut: Cut, receiver: Receiver, lost = 1): DeliveryRun {
  if (!CUTS.includes(cut)) throw new RangeError(`切れる所 ${String(cut)}`);
  if (!RECEIVERS.includes(receiver)) throw new RangeError(`受け手 ${String(receiver)}`);
  if (!Number.isInteger(lost) || lost < 0 || lost > 5) throw new RangeError(`消える回数 ${lost}`);
  const cutTimes = cut === "none" ? 0 : lost;
  const attempts: Attempt[] = [];
  let rows = 0;
  let known = false;
  for (let i = 0; i <= cutTimes; i++) {
    const cutHere = i < cutTimes;
    const reached = !(cutHere && cut === "request");
    let status: number | null = null;
    let added = false;
    if (reached) {
      if (receiver === "key" && known) status = 409;
      else {
        // InfluxDB's write API answers 204 (No Content); the receivers here answer 200.
        status = receiver === "series" ? 204 : 200;
        // The series DB merges the same point (same series and time) into one.
        added = receiver === "append" || !known;
      }
      known = true;
      if (added) rows += 1;
    }
    attempts.push({ reached, status, seen: cutHere ? null : status, added });
  }
  return { attempts, arrived: attempts.filter((a) => a.reached).length, rows };
}

/** The status code the gateway saw last (the one that ended the run). */
export function lastSeen(run: DeliveryRun): number {
  const s = run.attempts[run.attempts.length - 1]?.seen;
  if (s === null || s === undefined) throw new RangeError("最後の回に返事がありません");
  return s;
}
