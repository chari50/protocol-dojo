/**
 * Calculations of units 4-1 to 4-3, registered in CALCS (calcs.ts) so `computed:` and
 * TEST_VECTORS are checked against the same functions the views use.
 */
import { closestScale, doubleScaled, engineeringValue } from "./engvalue";
import { bitAsBool, type StateTable, stateText } from "./states";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string, fallback?: number): number {
  const v = input[key];
  if (v === undefined && fallback !== undefined) return fallback;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}

function table(input: CalcInput): StateTable {
  const t = input.table;
  if (!t || typeof t !== "object" || Array.isArray(t))
    throw new TypeError("table は {数: 状態} で書いてください");
  const out: Record<number, string> = {};
  for (const [k, v] of Object.entries(t)) {
    if (!/^\d+$/.test(k) || typeof v !== "string")
      throw new TypeError("table は {数: 状態} で書いてください");
    out[Number(k)] = v;
  }
  return out;
}

export const THEME4_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  eng_value: (input) => engineeringValue(num(input, "raw"), num(input, "scale", 1), num(input, "offset", 0)),
  double_scaled: (input) => doubleScaled(num(input, "raw"), num(input, "scale")),
  closest_scale: (input) => closestScale(num(input, "read"), num(input, "meter")),
  state_text: (input) => stateText(table(input), num(input, "value")) ?? "対応表にない",
  bit_bool: (input) => String(bitAsBool(num(input, "bit"))),
};
