/**
 * Unit 2-9: one OPC UA item watched by the server and sent to the client in notifications
 * (OPC 10000-4 v1.05.07 §5.13.1.2 sampling interval, §5.13.1.5 queue parameters,
 * §5.14.1.1 the publishing cycle and Publish requests).
 *
 * The model:
 * - The server looks at the value once per (revised) sampling interval. Sample times are
 *   (k − ½)·S from the start, so a sample never falls on a notification time nor (with the
 *   unit's change steps) on a change of the value: no two events coincide (L-179).
 * - A sample whose value differs from the previous sample goes into the item's queue.
 * - Each publishing interval [ (j−1)·P, j·P ), the queue is sent in one notification. When more
 *   changed samples come than the queue holds, the oldest are discarded (discardOldest TRUE),
 *   and the oldest value left gets the Overflow flag when the queue is larger than one.
 * - The value changes at every multiple of `changeEveryMs` (t = c, 2c, …).
 */

export interface OpcSubSetup {
  /** The sampling interval the client asks for, ms. */
  samplingMs: number;
  /** Queue size of the item. */
  queueSize: number;
  /** Publishing interval, ms. */
  publishingMs: number;
  /** The value changes every this many ms. */
  changeEveryMs: number;
  /** The fastest sampling interval the server allows for this item, ms (0: no limit). */
  minSamplingMs?: number;
}

export interface OpcCycle {
  /** Times (ms) the server looked at the value in this publishing interval. */
  sampled: number[];
  /** Times of the values sent in the notification, oldest first. */
  sent: number[];
  /** Times of the values discarded from the full queue. */
  dropped: number[];
  /** Whether the oldest value sent carries the Overflow flag. */
  overflow: boolean;
}

/** The sampling interval the server uses: never below its minimum (§5.13.1.2). */
export function revisedSampling(requestedMs: number, minimumMs = 0): number {
  if (!(requestedMs >= 0) || !(minimumMs >= 0)) throw new RangeError("間隔は 0 以上の数です");
  return Math.max(requestedMs, minimumMs);
}

/** The value seen at time t (it steps up at every multiple of `changeEveryMs`). */
export function valueAt(t: number, changeEveryMs: number): number {
  return Math.floor(t / changeEveryMs);
}

/** Sample times (k − ½)·S that fall in [from, to). */
export function sampleTimes(samplingMs: number, from: number, to: number): number[] {
  if (!(samplingMs > 0)) throw new RangeError("サンプリング間隔は 0 より大きい数です");
  const out: number[] = [];
  for (let k = Math.max(1, Math.ceil(from / samplingMs + 0.5)); (k - 0.5) * samplingMs < to; k++) {
    const t = (k - 0.5) * samplingMs;
    if (t >= from) out.push(t);
  }
  return out;
}

/** The notifications of the first `windowMs` (whole publishing intervals), one per interval. */
export function publishCycles(setup: OpcSubSetup, windowMs: number): OpcCycle[] {
  const { queueSize, publishingMs, changeEveryMs } = setup;
  if (!Number.isInteger(queueSize) || queueSize < 1)
    throw new RangeError("キューの大きさは 1 以上の整数です");
  if (!(publishingMs > 0) || !(changeEveryMs > 0)) throw new RangeError("間隔は 0 より大きい数です");
  const s = revisedSampling(setup.samplingMs, setup.minSamplingMs ?? 0);
  const cycles: OpcCycle[] = [];
  for (let start = 0; start + publishingMs <= windowMs; start += publishingMs) {
    const sampled = sampleTimes(s, start, start + publishingMs);
    const changed = sampled.filter((t) => valueAt(t, changeEveryMs) !== valueAt(t - s, changeEveryMs));
    const cut = Math.max(0, changed.length - queueSize);
    const dropped = changed.slice(0, cut);
    cycles.push({
      sampled,
      sent: changed.slice(cut),
      dropped,
      overflow: dropped.length > 0 && queueSize > 1,
    });
  }
  return cycles;
}

/** The first notification (the publishing interval that starts at 0). */
export function firstCycle(setup: OpcSubSetup): OpcCycle {
  const c = publishCycles(setup, setup.publishingMs)[0];
  if (!c) throw new RangeError("通知の間隔が短すぎます");
  return c;
}

/** Values of the item delivered in the first `windowMs`. */
export function valuesInWindow(setup: OpcSubSetup, windowMs: number): number {
  return publishCycles(setup, windowMs).reduce((n, c) => n + c.sent.length, 0);
}

/** How often the value changes within one publishing interval (0, P]. */
export function changesPerCycle(publishingMs: number, changeEveryMs: number): number {
  return Math.floor(publishingMs / changeEveryMs);
}
