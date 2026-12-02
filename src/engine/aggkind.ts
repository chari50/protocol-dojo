/**
 * Unit 7-5: one span of readings summed up in one number, and how the kind of value decides
 * which number means something. A state read at an instant (a temperature in ℃, a power in
 * kW) is summed up by its mean or its highest value; a value that keeps counting up (an energy
 * meter in kWh, 4-8) by the difference between its last and first readings, which is what was
 * used in the span. The mean of such a counting value is only a number in the middle of the
 * meter's readings.
 *
 * Product fact (facility-point-gateway): it sends each read value as it is (json_v1.py,
 * mapping.py) and computes no mean, highest value or difference; a point with a deadband is
 * sent only when it moved (deadband.py), so the mean of the values sent can differ from the mean
 * of the values read. Kept to the product card and the mentor note.
 */

export type AggKind = "mean" | "max" | "span";

export const AGG_KINDS: readonly AggKind[] = ["mean", "max", "span"];

const round1 = (v: number) => Math.round(v * 10) / 10;

function need(values: readonly number[]): void {
  if (!values.length) throw new RangeError("値がありません");
  if (!values.every((v) => Number.isFinite(v))) throw new RangeError("数でない値があります");
}

/** The sum of the readings, to 0.1. */
export function sumOf(values: readonly number[]): number {
  need(values);
  return round1(values.reduce((a, b) => a + b, 0));
}

/** One span's number: the mean (sum ÷ count, to 0.1), the highest value, or last − first (to 0.1). */
export function aggOf(values: readonly number[], kind: AggKind): number {
  need(values);
  if (kind === "max") return Math.max(...values);
  if (kind === "span") return round1((values.at(-1) as number) - (values[0] as number));
  return round1(values.reduce((a, b) => a + b, 0) / values.length);
}

/** A near miss for the mean: the mean of the first and the last readings only (to 0.1). */
export function midpointOf(values: readonly number[]): number {
  need(values);
  return round1(((values[0] as number) + (values.at(-1) as number)) / 2);
}

/** The last reading: what a table shows when it takes the meter's number now (a near miss for the mean). */
export function lastOf(values: readonly number[]): number {
  need(values);
  return values.at(-1) as number;
}

/**
 * The mean of power readings (kW) × the hours they span, to a whole kWh: the rough energy used
 * (4-7). Every reading weighs the same, both ends included, so it can differ a little from the
 * meter's last − first (the touch day: 245 kWh against 254; the trapezoid of the same reads
 * gives 255, so the gap is the weighting, not the hourly reads).
 */
export function meanTimesHours(values: readonly number[], hours: number): number {
  need(values);
  if (!Number.isFinite(hours) || hours <= 0) throw new RangeError("時間は正の数にしてください");
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * hours);
}

/** An amount shared over `parts` equal parts (to 0.1): what the mean of `parts` amounts is. */
export function shareOf(total: number, parts: number): number {
  if (!Number.isFinite(total) || !Number.isInteger(parts) || parts <= 0)
    throw new RangeError("合計は数、分ける数は1以上の整数にしてください");
  return round1(total / parts);
}
