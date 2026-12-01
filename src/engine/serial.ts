/**
 * Unit 3-4 「変換器の先の電力量計を読み分ける」: meters on an RS-485 line behind one
 * Modbus-TCP to serial converter. Pure functions:
 *
 * - distinctHosts: how many IP addresses the gateway sends to. Every device behind one
 *   converter is reached at the converter's IP (Modbus Messaging on TCP/IP Implementation
 *   Guide V1.0b §4.4.1.2: "The destination IP address identifies the bridge itself and the
 *   bridge uses the MODBUS Unit identifier to forward the request").
 * - serialRead: who answers a request to the converter with a unit identifier. The device
 *   with that station number answers; when none answers, the converter answers exception 0B
 *   ("The targeted device failed to respond", guide §4.4.2.5; V1.1b3 §7). Some converters
 *   stay silent instead (5-5).
 * - holdSeconds / roundWaits: facility-point-gateway polls devices that share one host:port
 *   over one connection, one request at a time (config/models.py ModbusConfig, a per-link
 *   asyncio.Lock in modbus/client.py). A device that does not answer keeps the link (the lock
 *   is held across retries) for retries + 1 attempts of timeout_s each, plus the backoff
 *   sleeps between attempts, min(2**attempt, 5) s (_client_retry.read_with_retry). Answer
 *   times on the line are left out, so the sums here are lower bounds.
 */

export interface LineDevice {
  name: string;
  /** Station number set in the device (the unit identifier the request must carry). */
  unitId: number;
  /** Powered and answering. */
  answers: boolean;
}

/** Number of different IP addresses in a list of request destinations. */
export function distinctHosts(hosts: readonly string[]): number {
  return new Set(hosts).size;
}

/** Exception 0B: the converter got no response from the target device (V1.1b3 §7). */
export const GATEWAY_TARGET_FAILED = 0x0b;

export type SerialReply = { kind: "value"; device: string } | { kind: "exception"; code: number };

/** The reply to one request sent to the converter with `unitId`. */
export function serialRead(line: readonly LineDevice[], unitId: number): SerialReply {
  if (!Number.isInteger(unitId) || unitId < 0 || unitId > 255)
    throw new RangeError("ユニットIDは 0〜255 の整数です（1バイト）");
  const d = line.find((x) => x.unitId === unitId);
  if (d?.answers) return { kind: "value", device: d.name };
  return { kind: "exception", code: GATEWAY_TARGET_FAILED };
}

/** Cap of one backoff sleep between attempts (_client_retry._BACKOFF_CAP_S). */
export const BACKOFF_CAP_S = 5;

/** Seconds slept between attempts: min(2**attempt, 5) before each of the `retries` retries. */
export function backoffSeconds(retries: number): number {
  return backoffSleeps(retries).reduce((a, b) => a + b, 0);
}

/** Each backoff sleep, in order: [1, 2, 4, 5, 5, …] for `retries` retries. */
export function backoffSleeps(retries: number): number[] {
  if (!Number.isInteger(retries) || retries < 0) throw new RangeError("retries は 0 以上の整数です");
  return Array.from({ length: retries }, (_, a) => Math.min(2 ** a, BACKOFF_CAP_S));
}

/**
 * Seconds the gateway keeps a shared link for a device that never answers: every attempt
 * waits timeout_s, and the backoff sleeps happen with the link still held (lower bound).
 */
export function holdSeconds(timeoutS: number, retries: number): number {
  if (!(timeoutS > 0) || !Number.isInteger(retries) || retries < 0)
    throw new RangeError("timeout_s は正の数、retries は 0 以上の整数です");
  return (retries + 1) * timeoutS + backoffSeconds(retries);
}

export interface RoundSlot {
  name: string;
  answers: boolean;
  /** Seconds spent before this read could start, waiting on devices that did not answer. */
  waitedS: number;
}

/**
 * One round over the line in order: each read waits for every earlier silent device's full
 * hold. Answer times are left out (they are short and depend on the line), so `waitedS`
 * counts only the waits on silent devices: a lower bound.
 */
export function roundWaits(line: readonly LineDevice[], timeoutS: number, retries: number): RoundSlot[] {
  const hold = holdSeconds(timeoutS, retries);
  let waited = 0;
  return line.map((d) => {
    const slot = { name: d.name, answers: d.answers, waitedS: waited };
    if (!d.answers) waited += hold;
    return slot;
  });
}
