/**
 * Unit 4-7 「単位の取り違え」: what a cloud graph shows when a point's unit text is wrong.
 *
 * - ℃ and ℉: t/℃ = (t/℉ − 32) × 5 ÷ 9. The scene's cloud draws on a ℃ axis: a value sent
 *   with unit degF is converted, one sent with degC is drawn as it is (a premise of the
 *   scene, stated on screen).
 * - kW and kWh: kW is power at an instant, kWh an amount of energy. Evenly spaced kW readings
 *   give the energy of a span as (sum of the readings) × (minutes between readings) ÷ 60,
 *   i.e. mean × hours. Adding the readings themselves (treating each as kWh) is 60 times too
 *   much for readings one minute apart.
 *
 * Product fact (facility-point-gateway): points.csv's `unit` is free text sent unchanged as
 * json_v1's `unit` (config/models.py PointConfig.unit, mapping.py, output/json_v1.py); the
 * gateway converts no unit.
 */

export type TempUnit = "degC" | "degF";
export type PowerUnit = "kW" | "kWh";

export const TEMP_UNITS: readonly TempUnit[] = ["degC", "degF"];
export const POWER_UNITS: readonly PowerUnit[] = ["kW", "kWh"];

/** Rounded to `digits` decimals, without a negative zero. */
export function roundTo(n: number, digits: number): number {
  const f = 10 ** digits;
  const r = Math.round(n * f) / f;
  return Object.is(r, -0) ? 0 : r;
}

/** ℉ → ℃, to 0.1. */
export function fToC(f: number): number {
  return roundTo(((f - 32) * 5) / 9, 1);
}

/** ℃ → ℉, to 0.1. */
export function cToF(c: number): number {
  return roundTo((c * 9) / 5 + 32, 1);
}

/** What the scene's ℃ graph draws for a value sent with this unit text. */
export function graphCelsius(value: number, unit: TempUnit): number {
  return unit === "degF" ? fToC(value) : value;
}

/** The ℉ → ℃ formula with the ×5÷9 forgotten: value − 32 (a near miss of the 予想). */
export function forgotFactor(value: number): number {
  return roundTo(value - 32, 1);
}

const sum = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);

/** Energy (kWh) of evenly spaced kW readings, `minutesEach` apart: sum × minutes ÷ 60. */
export function energyFromKw(readings: readonly number[], minutesEach: number): number {
  return roundTo((sum(readings) * minutesEach) / 60, 3);
}

/** The readings simply added up (what a receiver does with values it takes for kWh). */
export function addedUp(readings: readonly number[]): number {
  return roundTo(sum(readings), 3);
}

/**
 * What the scene's cloud shows as the span's energy: for kW it takes mean × hours, for kWh it
 * adds the values as amounts.
 */
export function cloudEnergy(readings: readonly number[], unit: PowerUnit, minutesEach: number): number {
  return unit === "kW" ? energyFromKw(readings, minutesEach) : addedUp(readings);
}

/** Energy of a steady `kw` held for `minutes`: kw × minutes ÷ 60. */
export function steadyEnergy(kw: number, minutes: number): number {
  return roundTo((kw * minutes) / 60, 3);
}

/** A run of readings: `count` values of `kw` each, for building the scene. */
export function steadyRun(kw: number, count: number): number[] {
  return Array.from({ length: count }, () => kw);
}
