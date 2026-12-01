/**
 * Sending one item over HTTPS (units 6-1 「HTTPS で送る」 and 6-2 「回線が切れている間の値」).
 * Mirrors facility-point-gateway's sender and drain loop so the course says what the product
 * does:
 *
 * - src/gateway/output/sender.py `classify_response`: 2xx and 409 are delivered, 401/403
 *   are an auth error, 408/425/429 are retried, any other 4xx is set aside (quarantine),
 *   5xx and anything else are retried. A connection that fails (no reply at all, e.g. the
 *   certificate check failed) is retried like a transport error.
 * - `_parse_retry_after`: the Retry-After seconds are honoured up to 120 s.
 * - src/gateway/buffer/drain.py: a retried row waits `min(30 × 2^attempts, 900)` seconds
 *   (`retry_delay`); an auth error waits a fixed 300 s (`_AUTH_RETRY_S`).
 * - src/gateway/buffer/store.py and runner.py: every read value is one outbox row; the
 *   sweep deletes pending rows older than `retention_hours` (default 72).
 */

/** What the gateway does with one item after an attempt. */
export type SendOutcome = "delivered" | "retry" | "auth" | "reject";

export const SEND_OUTCOMES: readonly SendOutcome[] = ["delivered", "retry", "auth", "reject"];

/** The outcome of an HTTP status code, as the product's classify_response decides it. */
export function sendOutcome(status: number): SendOutcome {
  if (!Number.isInteger(status) || status < 100 || status > 599)
    throw new RangeError(`not an HTTP status code: ${status}`);
  if (status === 409) return "delivered";
  if (status >= 200 && status < 300) return "delivered";
  if (status === 401 || status === 403) return "auth";
  if (status === 408 || status === 425 || status === 429) return "retry";
  if (status >= 400 && status < 500) return "reject";
  return "retry";
}

/** The longest Retry-After the product waits before its next attempt, s. */
export const RETRY_AFTER_CAP_S = 120;

/** Seconds waited for a Retry-After of `seconds`: clamped to 0..120. */
export function retryAfterWait(seconds: number): number {
  if (!Number.isFinite(seconds)) throw new RangeError("Retry-After must be a number of seconds");
  return Math.max(0, Math.min(seconds, RETRY_AFTER_CAP_S));
}

/** After an auth error (401/403) the outbox row waits this long, s. */
export const AUTH_RETRY_S = 300;
/** Long-horizon backoff of the drain loop: 30 s, 60 s, 120 s … capped at 15 minutes. */
export const OUTBOX_BACKOFF_BASE_S = 30;
export const OUTBOX_BACKOFF_MAX_S = 15 * 60;

/** Wait before the next try of a row already tried `attempts` times (0 = first failure), s. */
export function retryDelaySeconds(attempts: number): number {
  if (!Number.isInteger(attempts) || attempts < 0)
    throw new RangeError("attempts must be a whole number ≥ 0");
  return Math.min(OUTBOX_BACKOFF_BASE_S * 2 ** attempts, OUTBOX_BACKOFF_MAX_S);
}

/** The product's default retention of unsent rows, s (retention_hours: 72). */
export const RETENTION_DEFAULT_S = 72 * 3600;

/** Reads of one point while the line is down: one every `intervalS`, after the cut. */
export function readsDuring(outageS: number, intervalS: number): number {
  if (!(outageS >= 0)) throw new RangeError("outage must be ≥ 0");
  if (!(intervalS > 0)) throw new RangeError("interval must be > 0");
  return Math.floor(outageS / intervalS);
}

export interface Backlog {
  /** Items read while the line was down. */
  read: number;
  /** Items still in the outbox (younger than the retention). */
  kept: number;
  /** Items deleted unsent because they grew older than the retention. */
  dropped: number;
}

/**
 * The outbox after the line has been down `outageS` seconds: every read value of every
 * point is one item (nothing is overwritten), and items older than `retentionS` are gone.
 * The product's sweep runs once a minute, so near the limit the real count can differ by
 * the reads of that minute (the course says 「約」 then).
 */
export function outboxBacklog(
  points: number,
  intervalS: number,
  outageS: number,
  retentionS: number = RETENTION_DEFAULT_S,
): Backlog {
  if (!Number.isInteger(points) || points < 0) throw new RangeError("points must be a whole number ≥ 0");
  if (!(retentionS > 0)) throw new RangeError("retention must be > 0");
  const read = points * readsDuring(outageS, intervalS);
  const kept = points * readsDuring(Math.min(outageS, retentionS), intervalS);
  return { read, kept, dropped: read - kept };
}
