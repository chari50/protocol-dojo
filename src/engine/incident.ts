/**
 * Read load on a device (unit 8-1 「読むだけでも危ない」): how much of a device's time
 * answering the gateway takes. A device such as an air-handling controller answers one
 * question at a time, so the share of its time spent on the gateway is
 *
 *   share = requests per interval × seconds per request ÷ interval
 *
 * (requests per second × time per request, as facility-point-gateway's load estimate
 * counts requests per tick ÷ interval). At 1 (10 割) the device has no time left for
 * anyone else, e.g. the central monitoring system (中央監視).
 *
 * Shown to the learner in 割 (tenths of the whole). Times are handled in whole
 * milliseconds so 0.2 s × 5 gives exactly 1 s.
 */

function checkInput(requests: number, interval: number, seconds: number): number {
  if (!Number.isInteger(requests) || requests < 0)
    throw new RangeError("requests must be a whole number ≥ 0");
  if (!(interval > 0)) throw new RangeError("interval must be > 0");
  if (!(seconds > 0)) throw new RangeError("seconds per request must be > 0");
  return Math.round(seconds * 1000);
}

/** Questions per second: `requests` sent every `interval` seconds. */
export function requestsPerSecond(requests: number, interval: number): number {
  checkInput(requests, interval, 1);
  return requests / interval;
}

/** Share (0..) of the device's time spent answering: requests × seconds ÷ interval. */
export function busyShare(requests: number, interval: number, seconds: number): number {
  const ms = checkInput(requests, interval, seconds);
  return (requests * ms) / (interval * 1000);
}

/** The same share in 割 (tenths), rounded to one decimal: 0.5 → 5, 1 → 10, 1/30 → 0.3. */
export function busyWari(requests: number, interval: number, seconds: number): number {
  const ms = checkInput(requests, interval, seconds);
  return Math.round((requests * ms) / (interval * 10)) / 10;
}
