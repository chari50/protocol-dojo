/**
 * Unit 4-8: values that keep counting up from some start, the difference between two reads,
 * and the two ways such a value goes back: past its top it starts again from 0 (a wrap), and
 * a device that starts again counts again from 0 (a restart).
 *
 * - RFC 2578 §7.1.6: a Counter32 increases to 2^32−1 (4294967295) and then wraps to zero;
 *   it has no defined initial value; discontinuities normally occur at re-initialization of
 *   the management system.
 * - RFC 3418: sysUpTime is the time (hundredths of a second) since the network management
 *   portion of the system was last re-initialized, so it goes back when the agent restarts.
 * - An energy meter's own top is in its datasheet (here PM-9: 0〜999999 kWh), not 2^32.
 *
 * Product fact (facility-point-gateway): it sends the value read (× scale + offset) and
 * computes no difference; devclock.py reads sysUpTime.0 and devicehealth.py record_uptime()
 * calls a drop a restart (ignoring a drop from within 7 days of sysUpTime's own wrap).
 */

export const COUNTER32_MAX = 4294967295;

/** The difference as it is: cur − prev (negative after a wrap or a restart). */
export function rawDelta(prev: number, cur: number): number {
  return cur - prev;
}

/** The difference taking a smaller value as one wrap past `max` (max + 1 values per turn). */
export function wrapDelta(prev: number, cur: number, max: number): number {
  if (!Number.isInteger(prev) || !Number.isInteger(cur) || prev < 0 || cur < 0 || prev > max || cur > max)
    throw new RangeError(`0〜${max} の整数ではありません`);
  return cur >= prev ? cur - prev : cur + (max + 1) - prev;
}

/** The value one wrap-step reading of the 予想 gives: forgetting the step from max to 0. */
export function wrapDeltaOffByOne(prev: number, cur: number, max: number): number {
  return wrapDelta(prev, cur, max) - 1;
}

/** Advance a counter by `by`, wrapping past `max`. */
export function advance(value: number, by: number, max: number): number {
  return (value + by) % (max + 1);
}

export interface UptimeRead {
  value: number;
  /** sysUpTime, hundredths of a second. */
  uptime: number;
}

/** Whether the agent restarted between two reads: sysUpTime went back. */
export function restarted(prev: UptimeRead, cur: UptimeRead): boolean {
  return cur.uptime < prev.uptime;
}

/**
 * The difference to use: null when the agent restarted in between (the count before the
 * restart is unknown), otherwise the wrap-aware difference.
 */
export function usableDelta(prev: UptimeRead, cur: UptimeRead, max: number = COUNTER32_MAX): number | null {
  if (restarted(prev, cur)) return null;
  return wrapDelta(prev.value, cur.value, max);
}

/** sysUpTime after `minutes` (hundredths of a second: 6000 a minute). */
export function uptimeTicks(minutes: number): number {
  return minutes * 6000;
}

/** Days until sysUpTime (TimeTicks, 32 bits, 1/100 s) goes back to 0, rounded down. */
export function uptimeWrapDays(): number {
  return Math.floor(2 ** 32 / 100 / 86400);
}
