/**
 * Calculations of units 4-7 (engunits.ts) and 4-8 (counter.ts), registered in CALCS (calcs.ts)
 * so `computed:` and TEST_VECTORS are checked against the same functions the views use.
 */
import { rawDelta, uptimeTicks, uptimeWrapDays, usableDelta, wrapDelta } from "./counter";
import {
  cloudEnergy,
  cToF,
  forgotFactor,
  fToC,
  graphCelsius,
  type PowerUnit,
  steadyEnergy,
  type TempUnit,
} from "./engunits";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}
function tempUnit(input: CalcInput): TempUnit {
  const u = input.unit;
  if (u !== "degC" && u !== "degF") throw new TypeError("unit は degC か degF");
  return u;
}
function powerUnit(input: CalcInput): PowerUnit {
  const u = input.unit;
  if (u !== "kW" && u !== "kWh") throw new TypeError("unit は kW か kWh");
  return u;
}
/** `runs`: [[kW, count], …] → the readings, one minute apart unless `minutes` says otherwise. */
function runs(input: CalcInput): number[] {
  const v = input.runs;
  if (!Array.isArray(v)) throw new TypeError("runs は [kW, 回数] の配列です");
  return v.flatMap((r) => {
    if (!Array.isArray(r) || r.length !== 2 || !r.every((x) => typeof x === "number"))
      throw new TypeError("runs は [kW, 回数] の配列です");
    return Array.from({ length: r[1] as number }, () => r[0] as number);
  });
}

export const UNITCOUNT_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 4-7: ℉ → ℃ to 0.1. */
  f_to_c: (input) => fToC(num(input, "f")),
  /** 4-7: ℃ → ℉ to 0.1. */
  c_to_f: (input) => cToF(num(input, "c")),
  /** 4-7: the ℉ formula with ×5÷9 forgotten. */
  minus_32: (input) => forgotFactor(num(input, "value")),
  /** 4-7: what the ℃ graph draws for a value sent with this unit. */
  graph_celsius: (input) => graphCelsius(num(input, "value"), tempUnit(input)),
  /** 4-7: the span's energy the scene's cloud shows (kW: mean × hours, kWh: added up). */
  cloud_energy: (input) =>
    cloudEnergy(runs(input), powerUnit(input), input.minutes === undefined ? 1 : num(input, "minutes")),
  /** 4-7: a steady kW held for some minutes, in kWh. */
  steady_kwh: (input) => steadyEnergy(num(input, "kw"), num(input, "minutes")),
  /** 4-8: cur − prev as it is. */
  raw_delta: (input) => rawDelta(num(input, "prev"), num(input, "cur")),
  /** 4-8: the difference counting one wrap past max. */
  wrap_delta: (input) => wrapDelta(num(input, "prev"), num(input, "cur"), num(input, "max")),
  /** 4-8: the difference to use, or "restart" when sysUpTime went back. */
  usable_delta: (input) => {
    const d = usableDelta(
      { value: num(input, "prev"), uptime: num(input, "prev_uptime") },
      { value: num(input, "cur"), uptime: num(input, "cur_uptime") },
    );
    return d === null ? "restart" : d;
  },
  /** 4-8: max + 1 (what a wrap adds back). */
  wrap_add: (input) => num(input, "max") + 1,
  /** 4-8: sysUpTime after the given minutes. */
  uptime_ticks: (input) => uptimeTicks(num(input, "minutes")),
  /** 4-8: days until sysUpTime wraps. */
  uptime_wrap_days: () => uptimeWrapDays(),
};
