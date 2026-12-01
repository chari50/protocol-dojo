/**
 * Unit 6-3 「API が受け付けないときの送り直し」: when the gateway sends one outbox item again, and
 * how many requests that costs. Mirrors facility-point-gateway (send.ts holds the shared rules):
 *
 * - src/gateway/buffer/drain.py `retry_delay(attempts)`: a row that failed with a retry outcome
 *   waits `min(30 × 2^attempts, 900)` seconds before it is due again, so its sends start at
 *   0, 30, 90, 210, 450, 930 s and then every 900 s. There is no jitter on this long horizon.
 * - src/gateway/output/sender.py `send`: each of those sends tries up to `max_send_attempts`
 *   (default 3) requests a second or two apart (tenacity `wait_exponential_jitter(multiplier=0.5,
 *   max=10)`). The course counts one send as one 回 and says so on the screen.
 * - `classify_response`: 400・404・422 and the other 4xx (but 401・403・408・425・429) are set
 *   aside (`quarantine`), never sent again by themselves; 429・5xx and no reply are retried.
 * - src/gateway/buffer/store.py `enqueue`: the payload is stored as JSON when it is read, and the
 *   same JSON is sent on every retry.
 *
 * Times are seconds from the first send (t = 0). A window [0, windowS) leaves its end out.
 */
import {
  OUTBOX_BACKOFF_MAX_S,
  RETENTION_DEFAULT_S,
  readsDuring,
  retryDelaySeconds,
  sendOutcome,
} from "./send";

function checkWindow(windowS: number): void {
  if (!(Number.isFinite(windowS) && windowS > 0))
    throw new RangeError(`時間 ${windowS} 秒は正の数にしてください`);
}

/**
 * The times of the sends of one item that keeps failing, with the product's widening wait
 * (30 s doubled each time, capped at 15 minutes), within [0, windowS). `cap: false` leaves the
 * cap out (the 予想's near-miss).
 */
export function backoffTimes(windowS: number, cap = true): number[] {
  checkWindow(windowS);
  const out: number[] = [];
  let t = 0;
  for (let k = 0; t < windowS; k++) {
    out.push(t);
    t += cap ? retryDelaySeconds(k) : 30 * 2 ** k;
  }
  return out;
}

/**
 * The sends counted up to the one that goes through, when the API takes the item again at windowS:
 * the sends in [0, windowS) and the first one at or after windowS. This is the 予想's other reading
 * (count the delivering send too); the 予想 counts only [0, windowS), and a guard test keeps this
 * count, with and without the cap, off every version's answer (L-145・L-308).
 */
export function backoffSendsToDelivery(windowS: number, cap = true): number {
  return backoffTimes(windowS, cap).length + 1;
}

/** The times of the sends of one failing item sent again every `everyS` seconds, in [0, windowS). */
export function fixedTimes(windowS: number, everyS: number): number[] {
  checkWindow(windowS);
  if (!(Number.isFinite(everyS) && everyS > 0))
    throw new RangeError(`間隔 ${everyS} 秒は正の数にしてください`);
  const out: number[] = [];
  for (let t = 0; t < windowS; t += everyS) out.push(t);
  return out;
}

/** The 触る's two replies: an API too busy for a while (429), and one that rejects the JSON (400). */
export type RetryScene = "busy" | "reject";
export const RETRY_SCENES: readonly RetryScene[] = ["busy", "reject"];
/** How the item is sent again: every 10 s, with the widening wait, or set aside after one send. */
export type RetryHow = "fixed" | "backoff" | "aside";
export const RETRY_HOWS: readonly RetryHow[] = ["fixed", "backoff", "aside"];

/** The 触る's numbers: the busy API answers 429 for its first 10 minutes; 30 minutes are run. */
export const BUSY_FOR_S = 600;
export const FIXED_EVERY_S = 10;
export const RUN_WINDOW_S = 1800;

/** The API's reply at time t in a scene. */
export function sceneStatus(scene: RetryScene, t: number): number {
  if (scene === "reject") return 400;
  return t < BUSY_FOR_S ? 429 : 200;
}

export interface RetryRun {
  /** Requests sent (one per send, until it went through or the window ended). */
  requests: number;
  /** The replies, in order. */
  statuses: number[];
  /** When it went through, s, or null. */
  deliveredAt: number | null;
  /** Where the item is at the end: gone (delivered), still in the outbox, or set aside. */
  end: "delivered" | "outbox" | "aside";
}

/** One item sent in a scene, the given way, for `windowS` seconds. */
export function retryRun(scene: RetryScene, how: RetryHow, windowS = RUN_WINDOW_S): RetryRun {
  const times =
    how === "fixed" ? fixedTimes(windowS, FIXED_EVERY_S) : how === "backoff" ? backoffTimes(windowS) : [0];
  const statuses: number[] = [];
  for (const t of times) {
    const status = sceneStatus(scene, t);
    statuses.push(status);
    if (sendOutcome(status) === "delivered")
      return { requests: statuses.length, statuses, deliveredAt: t, end: "delivered" };
    if (how === "aside") return { requests: 1, statuses, deliveredAt: null, end: "aside" };
  }
  return { requests: statuses.length, statuses, deliveredAt: null, end: "outbox" };
}

/** What the product does with a reply: wait and send again, or set the item aside. */
export function productHow(status: number): RetryHow | "delivered" | "auth" {
  const o = sendOutcome(status);
  if (o === "retry") return "backoff";
  if (o === "reject") return "aside";
  return o;
}

/**
 * Items of one point that the API rejects every time, kept in the outbox when they are sent again
 * every `retryEveryS` seconds instead of being set aside: one new item per read, each kept until
 * the retention deletes it. Returns the items held once the outbox is at its retention, and the
 * requests they cost per minute.
 */
export function rejectedPile(
  intervalS: number,
  retryEveryS: number,
  retentionS: number = RETENTION_DEFAULT_S,
): { kept: number; perMinute: number } {
  if (!(retryEveryS > 0)) throw new RangeError("retryEveryS must be > 0");
  const kept = readsDuring(retentionS, intervalS);
  return { kept, perMinute: (kept * 60) / retryEveryS };
}

/** The longest wait between two sends of one item, s (the cap). */
export const LONGEST_WAIT_S = OUTBOX_BACKOFF_MAX_S;
