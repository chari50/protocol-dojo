import type { Reading } from "./polling";
import { fromTenths, mulberry32, toTenths } from "./rng";

/**
 * Change of value (BACnet COV): after SubscribeCOV the device sends one notification
 * right away, then one each time the value has moved by COV_Increment or more since the
 * last value it sent. Smaller changes are not sent (the deadband). When the subscription's
 * lifetime runs out the device stops sending, and nothing tells the subscriber.
 *
 * Values are compared in tenths of a degree, so the increment must be a multiple of 0.1 ℃.
 */
export interface CovSignalInput {
  seed: number;
  /** Length of the record, s. */
  duration: number;
  /** The device evaluates the value every `tick` s. */
  tick: number;
  /** Base temperature, ℃. */
  base: number;
  /** A larger change late in the record: from `at` s the value is `delta` ℃ off and stays. */
  jump?: { at: number; delta: number };
}

export interface CovInput {
  signal: CovSignalInput;
  /** COV_Increment, ℃. */
  increment: number;
  /** Subscription lifetime, s. 0 = never expires. */
  lifetime: number;
}

export interface CovResult {
  /** The true value at each tick (t = 0, tick, 2 * tick, ...). */
  truth: Reading[];
  notifications: Reading[];
  /** When the subscription expired, or null. */
  expiredAt: number | null;
  /** Largest gap, ℃, between the true value and the last notified value while subscribed. */
  gapWhileSubscribed: number;
  /** Largest gap after the subscription expired (0 if it never did). */
  gapAfterExpiry: number;
}

/** A bounded random walk in 0.1 ℃ steps (at most ±0.4 ℃) around `base`, plus the optional jump. */
export function covSignal(s: CovSignalInput): Reading[] {
  if (!(s.tick > 0)) throw new RangeError("tick must be > 0");
  const rnd = mulberry32(s.seed);
  const base = toTenths(s.base);
  let dev = 0;
  const out: Reading[] = [];
  for (let t = 0; t <= s.duration; t += s.tick) {
    if (t > 0) {
      const r = rnd();
      const step = r < 0.3 ? -1 : r < 0.6 ? 1 : 0;
      if (Math.abs(dev + step) <= 4) dev += step;
    }
    const jump = s.jump && t >= s.jump.at ? toTenths(s.jump.delta) : 0;
    out.push({ t, v: fromTenths(base + dev + jump) });
  }
  return out;
}

/** Notifications for a given true signal (exported so vectors can use a hand-written signal). */
export function covNotify(truth: readonly Reading[], increment: number, lifetime: number): CovResult {
  const inc = toTenths(increment);
  if (inc <= 0 || Math.abs(increment * 10 - inc) > 1e-9) {
    throw new RangeError("increment must be a positive multiple of 0.1");
  }
  const expiredAt = lifetime > 0 ? lifetime : null;
  const notifications: Reading[] = [];
  let last: number | null = null;
  let gapIn = 0;
  let gapOut = 0;
  for (const r of truth) {
    const v = toTenths(r.v);
    const subscribed = expiredAt === null || r.t < expiredAt;
    if (subscribed && (last === null || Math.abs(v - last) >= inc)) {
      notifications.push({ t: r.t, v: r.v });
      last = v;
    }
    const gap = last === null ? 0 : Math.abs(v - last);
    if (subscribed) gapIn = Math.max(gapIn, gap);
    else gapOut = Math.max(gapOut, gap);
  }
  return {
    truth: [...truth],
    notifications,
    expiredAt,
    gapWhileSubscribed: fromTenths(gapIn),
    gapAfterExpiry: fromTenths(gapOut),
  };
}

export function cov(input: CovInput): CovResult {
  return covNotify(covSignal(input.signal), input.increment, input.lifetime);
}

/** Whether a change of `delta` ℃ since the last notified value is sent at this COV_Increment. */
export function covSends(delta: number, increment: number): boolean {
  const inc = toTenths(increment);
  if (inc <= 0) throw new RangeError("increment must be > 0");
  return Math.abs(toTenths(delta)) >= inc;
}

/**
 * One change the 2-2 learner looks at before seeing the result: at `t` the true value is
 * `now`, the last value the device sent is `last`. `sent` is what cov() did; `why` says
 * which rule decided it.
 */
export interface CovCase {
  t: number;
  last: number;
  now: number;
  /** now − last, ℃ (rounded to 0.1). */
  delta: number;
  sent: boolean;
  why: "small" | "over" | "expired";
}

/**
 * The three changes 2-2 asks about, in time order: the largest change that stayed under
 * the increment while subscribed (not sent), the first change that reached it (sent), and
 * the first change that would have reached it after the subscription ran out (not sent).
 * A case is left out when the record has none of that kind.
 */
export function covCases(input: CovInput): CovCase[] {
  const r = cov(input);
  const inc = toTenths(input.increment);
  const sentAt = new Set(r.notifications.map((n) => n.t));
  let last: number | null = null;
  let small: CovCase | null = null;
  let over: CovCase | null = null;
  let expired: CovCase | null = null;
  for (const x of r.truth) {
    const subscribed = r.expiredAt === null || x.t < r.expiredAt;
    if (last !== null) {
      const d = toTenths(x.v) - last;
      const c = { t: x.t, last: fromTenths(last), now: x.v, delta: fromTenths(d) };
      if (subscribed && sentAt.has(x.t) && !over) over = { ...c, sent: true, why: "over" };
      if (subscribed && !sentAt.has(x.t) && d !== 0 && Math.abs(d) < inc) {
        if (!small || Math.abs(d) > Math.abs(toTenths(small.delta)))
          small = { ...c, sent: false, why: "small" };
      }
      if (!subscribed && Math.abs(d) >= inc && !expired) expired = { ...c, sent: false, why: "expired" };
    }
    if (subscribed && sentAt.has(x.t)) last = toTenths(x.v);
  }
  return [small, over, expired].filter((c): c is CovCase => c !== null).sort((a, b) => a.t - b.t);
}
