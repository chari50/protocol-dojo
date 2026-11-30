import { isoWithOffset } from "./payload";

/**
 * Unit 5-2 「3つの時刻」: the three times of one value.
 *
 * - source_ts: the time the value's source put on it. In OPC UA it is the DataValue's
 *   SourceTimestamp, which shows the last change of the value or its status
 *   (OPC 10000-4 v1.05.07 §7.11.3). Modbus responses carry no time (V1.1b3 §6.3), and an
 *   SNMP Trap carries sysUpTime, the time since the agent was re-initialised (RFC 3416
 *   §4.2.6, RFC 3418), not a date; then there is no source_ts.
 * - gateway_ts: when the gateway got the value (read it, or a Trap arrived at it).
 * - received_ts: when the cloud received it; later by however long the value waited in
 *   the outbox.
 */
export interface ThreeTimes {
  /** null: the protocol brings no time from the device. */
  source: number | null;
  gateway: number;
  received: number;
}

/**
 * The three times (UTC ms) of one value: the gateway read it at `readAt`, the source last
 * changed it `sourceAgeS` seconds before (null: no source time), it waited `outboxMin`
 * minutes in the outbox and took `sendS` seconds to reach the cloud.
 */
export function threeTimes(
  readAt: number,
  sourceAgeS: number | null,
  outboxMin: number,
  sendS: number,
): ThreeTimes {
  for (const [k, v] of [
    ["readAt", readAt],
    ["outboxMin", outboxMin],
    ["sendS", sendS],
  ] as const)
    if (!Number.isFinite(v) || (k !== "readAt" && v < 0)) throw new RangeError(`${k}: ${v}`);
  if (sourceAgeS !== null && (!Number.isFinite(sourceAgeS) || sourceAgeS < 0))
    throw new RangeError(`sourceAgeS: ${sourceAgeS}`);
  return {
    source: sourceAgeS === null ? null : readAt - sourceAgeS * 1000,
    gateway: readAt,
    received: readAt + outboxMin * 60_000 + sendS * 1000,
  };
}

/** Seconds from one RFC 3339 time to another (negative when `to` is earlier). */
export function tsGapSeconds(from: string, to: string): number {
  const a = Date.parse(from);
  const b = Date.parse(to);
  if (Number.isNaN(a) || Number.isNaN(b)) throw new RangeError(`not a time: ${from} / ${to}`);
  return Math.round((b - a) / 1000);
}

/** A gap in seconds as the learner reads it: 「1時間0分2秒」「30秒」「−30秒」. */
export function formatGap(seconds: number): string {
  if (!Number.isInteger(seconds)) throw new RangeError(`not whole seconds: ${seconds}`);
  const sign = seconds < 0 ? "−" : "";
  let s = Math.abs(seconds);
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  if (h) return `${sign}${h}時間${m}分${s}秒`;
  if (m) return `${sign}${m}分${s}秒`;
  return `${sign}${s}秒`;
}

/** The three times as RFC 3339 text with the site's offset (source null: no source time). */
export function threeTimesIso(t: ThreeTimes, offsetMin: number) {
  return {
    source_ts: t.source === null ? null : isoWithOffset(t.source, offsetMin),
    gateway_ts: isoWithOffset(t.gateway, offsetMin),
    received_ts: isoWithOffset(t.received, offsetMin),
  };
}
