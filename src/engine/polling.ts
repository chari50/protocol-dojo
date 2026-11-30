import { fromTenths, mulberry32, toTenths } from "./rng";

/**
 * Polling: the gateway reads a value every `interval` seconds and only knows the values
 * at those instants. A change shorter than the interval can fall between two reads.
 *
 * The true signal comes from a seed: a base temperature with a small wobble (a new
 * random level every 10 s, linear in between) and one short rectangular peak.
 * Seconds and ℃ throughout, rounded to the sensor's 0.1 ℃.
 */
export interface PollingSignalInput {
  seed: number;
  /** Length of the record, whole seconds. */
  duration: number;
  /** Base temperature, ℃. */
  base: number;
  /** Largest wobble around the base, ℃ (0 = flat). */
  wobble: number;
  /** A short peak: starts at `start` s, lasts `length` s, `rise` ℃ above the signal. */
  peak: { start: number; length: number; rise: number };
}

export interface PollingInput {
  signal: PollingSignalInput;
  /** Seconds between two reads. */
  interval: number;
  /** Time of the first read, s (reads at firstRead mod interval + k * interval). */
  firstRead: number;
}

export interface Reading {
  t: number;
  v: number;
}

export interface PollingResult {
  /** The true value at every whole second, index 0..duration. */
  truth: number[];
  /** What the gateway read. */
  samples: Reading[];
  /** Whether at least one read fell inside the peak. */
  peakSeen: boolean;
  /** Highest value read, ℃. */
  maxSeen: number;
  /** Highest true value, ℃. */
  truePeak: number;
}

const WOBBLE_STEP = 10;

/** The true value at every whole second (index = seconds). Same input, same array. */
export function pollingSignal(s: PollingSignalInput): number[] {
  if (!Number.isInteger(s.duration) || s.duration <= 0) {
    throw new RangeError("duration must be a positive whole number of seconds");
  }
  const rnd = mulberry32(s.seed);
  const w = toTenths(s.wobble);
  const knots: number[] = [];
  for (let i = 0; i <= Math.ceil(s.duration / WOBBLE_STEP); i++) {
    knots.push(w === 0 ? 0 : Math.floor(rnd() * (2 * w + 1)) - w);
  }
  const base = toTenths(s.base);
  const rise = toTenths(s.peak.rise);
  const out: number[] = [];
  for (let t = 0; t <= s.duration; t++) {
    const k = Math.floor(t / WOBBLE_STEP);
    const f = (t % WOBBLE_STEP) / WOBBLE_STEP;
    const a = knots[k] ?? 0;
    const b = knots[k + 1] ?? a;
    const inPeak = t >= s.peak.start && t < s.peak.start + s.peak.length;
    out.push(fromTenths(base + Math.round(a + (b - a) * f) + (inPeak ? rise : 0)));
  }
  return out;
}

/** Read times within one record: firstRead mod interval, then every interval, up to duration. */
export function readTimes(duration: number, interval: number, firstRead: number): number[] {
  if (!(interval > 0)) throw new RangeError("interval must be > 0");
  const out: number[] = [];
  for (let t = firstRead % interval; t <= duration; t += interval) out.push(t);
  return out;
}

export function polling(input: PollingInput): PollingResult {
  const truth = pollingSignal(input.signal);
  const { start, length } = input.signal.peak;
  const samples = readTimes(input.signal.duration, input.interval, input.firstRead).map((t) => ({
    t,
    v: truth[Math.floor(t)] ?? Number.NaN,
  }));
  return {
    truth,
    samples,
    peakSeen: samples.some((s) => s.t >= start && s.t < start + length),
    maxSeen: Math.max(...samples.map((s) => s.v)),
    truePeak: Math.max(...truth),
  };
}

/** Reads per hour for `points` points at this interval: the load on the line and the device. */
export function readsPerHour(points: number, interval: number): number {
  if (!(interval > 0)) throw new RangeError("interval must be > 0");
  return Math.round((points * 3600) / interval);
}

/**
 * The read interval the 2-1 question asks about (「{interval}秒ごとに読むと、{peak}秒
 * 続いた山は残る？」): the shortest of `intervals` that is longer than the peak and
 * misses it with this first read. So the question always pairs an interval longer than
 * the peak, and the 触る step shows the peak missed at that interval.
 * Throws when no interval qualifies (a version the question cannot use).
 */
export function questionInterval(
  input: Omit<PollingInput, "interval">,
  intervals: readonly number[],
): number {
  const peak = input.signal.peak.length;
  const found = [...intervals]
    .sort((a, b) => a - b)
    .find((n) => n > peak && !polling({ ...input, interval: n }).peakSeen);
  if (found === undefined) throw new RangeError(`no interval longer than the ${peak} s peak misses it`);
  return found;
}
