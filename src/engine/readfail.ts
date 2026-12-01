/**
 * Unit 2-6: what a Modbus-TCP read that fails looks like from the gateway, by the kind of
 * failure. Modelled on facility-point-gateway:
 *
 * - modbus/client.py: an exception response with code 01・02・03 is a configuration error
 *   that "will fail identically on every retry", so it is fatal to the retry loop (one
 *   request). Any other code (04, 06, 0A, 0B, …) stays transient and is retried. A refused
 *   or failed connection raises ConnectionError("could not connect to host:port") before a
 *   request is sent.
 * - _client_retry.py: retries + 1 attempts, each bounded by timeout_s, with a backoff sleep
 *   of min(2**attempt, 5) s before each retry (serial.ts backoffSleeps).
 * - mapping.py / runner.py: every failed read becomes quality comm_error with no value
 *   (JSON null); it is sent while send_comm_error_quality is true (the default).
 *
 * Modbus Application Protocol V1.1b3 §7: a server that does not receive the request returns
 * nothing (the client times out); one that cannot handle it returns an exception response.
 */
import { backoffSleeps, holdSeconds } from "./serial";

/** facility-point-gateway's ModbusDeviceConfig defaults. */
export const PRODUCT_TIMEOUT_S = 5;
export const PRODUCT_RETRIES = 2;

/** Exception codes the product does not retry (modbus/client.py _FATAL_EXCEPTION_CODES). */
export const FATAL_EXCEPTION_CODES: readonly number[] = [1, 2, 3];

/**
 * - ok: the value comes back
 * - refused: the TCP connection is not made (no request goes out)
 * - silent: connected, the request goes out, no reply before timeout_s
 * - exception: the device replies with an exception code
 */
export type FailKind = "ok" | "refused" | "silent" | "exception";

export interface ReadCase {
  kind: FailKind;
  /** The exception code when kind is "exception". */
  code?: number;
}

function checkCase(c: ReadCase): void {
  if (c.kind === "exception") {
    if (!Number.isInteger(c.code) || (c.code ?? 0) < 1 || (c.code ?? 0) > 0xff)
      throw new RangeError("exception には 1〜255 の例外コードが要ります");
  } else if (c.code !== undefined) throw new RangeError("例外コードは exception のときだけ書きます");
}

function checkRetries(retries: number): void {
  if (!Number.isInteger(retries) || retries < 0) throw new RangeError("retries は 0 以上の整数です");
}

/** Whether the product tries again after this failure. */
export function isRetried(c: ReadCase): boolean {
  checkCase(c);
  if (c.kind === "ok") return false;
  if (c.kind === "exception") return !FATAL_EXCEPTION_CODES.includes(c.code ?? 0);
  return true;
}

/** Attempts in one read: 1 when it works or cannot be helped by trying again, else retries + 1. */
export function attemptsFor(c: ReadCase, retries = PRODUCT_RETRIES): number {
  checkRetries(retries);
  return isRetried(c) ? retries + 1 : 1;
}

/** Requests that actually go out to the device in one read (a refused connection sends none). */
export function requestsSent(c: ReadCase, retries = PRODUCT_RETRIES): number {
  return c.kind === "refused" ? 0 : attemptsFor(c, retries);
}

export interface ReadAttempt {
  /** Seconds from the start of the read when this attempt starts. */
  at: number;
  /** Seconds the attempt lasts (timeout_s when nothing comes back). */
  lasts: number;
}

/**
 * Each attempt of one read, in order. `replyS` is how long a reply (a value or an exception)
 * takes; a refused connection is taken as answered at once (0 s), a silent device costs the
 * whole timeout_s. Backoff sleeps come between attempts.
 */
export function attemptTimeline(
  c: ReadCase,
  timeoutS = PRODUCT_TIMEOUT_S,
  retries = PRODUCT_RETRIES,
  replyS = 0,
): ReadAttempt[] {
  if (!(timeoutS > 0) || !(replyS >= 0)) throw new RangeError("timeout_s は正の数、replyS は 0 以上です");
  const n = attemptsFor(c, retries);
  const lasts = c.kind === "silent" ? timeoutS : c.kind === "refused" ? 0 : replyS;
  const sleeps = backoffSleeps(retries);
  const out: ReadAttempt[] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    out.push({ at: round3(t), lasts });
    t += lasts + (i < n - 1 ? (sleeps[i] ?? 0) : 0);
  }
  return out;
}

/** Seconds from the start of the read until the gateway gives up (or has the value). */
export function giveUpSeconds(
  c: ReadCase,
  timeoutS = PRODUCT_TIMEOUT_S,
  retries = PRODUCT_RETRIES,
  replyS = 0,
): number {
  if (c.kind === "silent" && attemptsFor(c, retries) === retries + 1) {
    // Same figure as 3-4's hold on a silent device.
    return holdSeconds(timeoutS, retries);
  }
  const t = attemptTimeline(c, timeoutS, retries, replyS);
  const last = t.at(-1) as ReadAttempt;
  return round3(last.at + last.lasts);
}

const round3 = (x: number): number => Math.round(x * 1000) / 1000;

/** The quality json_v1 carries for the read: comm_error for every failure (mapping.py). */
export function readQuality(c: ReadCase): "good" | "comm_error" {
  checkCase(c);
  return c.kind === "ok" ? "good" : "comm_error";
}

/** The value json_v1 carries: the reading when it worked, null when it failed (never 0). */
export function sentValue(c: ReadCase, reading: number): number | null {
  return readQuality(c) === "good" ? reading : null;
}

/** Whether the failed read is still sent (runner.py: send_comm_error_quality, default true). */
export function isSent(c: ReadCase, sendCommError = true): boolean {
  return readQuality(c) === "good" || sendCommError;
}
