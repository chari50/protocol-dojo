/**
 * The raw value and the engineering value (units 4-1 and 4-2). A device holds a number
 * (the raw value, e.g. 235 in a register); people read the engineering value (23.5℃).
 * facility-point-gateway converts with `value = raw * scale + offset`
 * (PointConfig.scale / PointConfig.offset, src/gateway/config/models.py), applied in the
 * gateway before the value is sent (modbus/decode.py apply_scaling). The arithmetic here is
 * the same; results are rounded to the decimal places the inputs carry, so the screen
 * never shows 8.200000000000003.
 */

/** Decimal places of a number as written: 0.1 → 1, 0.01 → 2, 23.5 → 1, 235 → 0. */
export function decimalPlaces(n: number): number {
  if (!Number.isFinite(n)) throw new RangeError(`not a number: ${n}`);
  const s = String(Math.abs(n));
  const e = /e-(\d+)$/i.exec(s);
  if (e) {
    const mant = s.split(/e/i)[0] ?? "";
    const dot = mant.indexOf(".");
    return Number(e[1]) + (dot < 0 ? 0 : mant.length - dot - 1);
  }
  const dot = s.indexOf(".");
  return dot < 0 ? 0 : s.length - dot - 1;
}

/** value = raw × scale + offset, exact to the decimal places of the inputs (235, 0.1 → 23.5). */
export function engineeringValue(raw: number, scale: number, offset = 0): number {
  for (const [k, v] of [
    ["raw", raw],
    ["scale", scale],
    ["offset", offset],
  ] as const)
    if (!Number.isFinite(v)) throw new RangeError(`${k} must be a finite number: ${v}`);
  if (scale === 0) throw new RangeError("scale must not be 0");
  const places = Math.max(decimalPlaces(raw) + decimalPlaces(scale), decimalPlaces(offset));
  const v = Number((raw * scale + offset).toFixed(places));
  return Object.is(v, -0) ? 0 : v;
}

/** Whether the engineering value is the same number as the raw value (scale 1, offset 0). */
export function sameAsRaw(raw: number, scale: number, offset = 0): boolean {
  return engineeringValue(raw, scale, offset) === raw;
}

/**
 * Three numbers a learner may put into `value` for a raw reading (4-1's choices): the
 * right value, then the usual mistakes in this order until there are three distinct ones —
 * the raw value itself (conversion forgotten), the raw value times the scale (offset
 * forgotten), the raw value plus the offset (scale forgotten), ×0.1 and ×0.01. Ascending.
 */
export function valueCandidates(raw: number, scale: number, offset = 0): number[] {
  const right = engineeringValue(raw, scale, offset);
  const mistakes = [
    raw,
    engineeringValue(raw, scale, 0),
    engineeringValue(raw, 1, offset),
    engineeringValue(raw, 0.1),
    engineeringValue(raw, 0.01),
  ];
  const out = [right];
  for (const m of mistakes) if (out.length < 3 && !out.includes(m)) out.push(m);
  return out.sort((a, b) => a - b);
}

/** The scales 4-2 lets the learner try. */
export const SCALE_STEPS = [1, 0.1, 0.01] as const;

/** Whether a reading agrees with a handheld meter within its tolerance (both in the same unit). */
export function matchesMeter(value: number, meter: number, tolerance: number): boolean {
  if (!(tolerance >= 0)) throw new RangeError(`tolerance must be >= 0: ${tolerance}`);
  return Math.abs(engineeringValue(value, 1, -meter)) <= tolerance;
}

/**
 * The scale (of `steps`) whose value is nearest the handheld meter. 4-2 checks that it is
 * also the only one within the meter's tolerance.
 */
export function closestScale(read: number, meter: number, steps: readonly number[] = SCALE_STEPS): number {
  let best = steps[0];
  let gap = Number.POSITIVE_INFINITY;
  for (const s of steps) {
    const d = Math.abs(engineeringValue(read, s) - meter);
    if (d < gap) {
      gap = d;
      best = s;
    }
  }
  if (best === undefined) throw new RangeError("no scales to try");
  return best;
}

/** The scales of `steps` that agree with the meter. */
export function matchingScales(
  read: number,
  meter: number,
  tolerance: number,
  steps: readonly number[] = SCALE_STEPS,
): number[] {
  return steps.filter((s) => matchesMeter(engineeringValue(read, s), meter, tolerance));
}

/**
 * The value after the scale is applied twice: in the gateway (points.csv scale), then again
 * by the receiver from the register list (23.5 at ×0.1 → 2.35).
 */
export function doubleScaled(raw: number, scale: number): number {
  return engineeringValue(engineeringValue(raw, scale), scale);
}
