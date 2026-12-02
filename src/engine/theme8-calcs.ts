/**
 * Calculations of units 8-4 (guards.ts) and 8-5 (segment.ts), registered in CALCS (calcs.ts) so
 * `computed:` and TEST_VECTORS are checked against the same functions the views use.
 */
import { GUARDS, type GuardSet, stopAt, type WriteAttempt } from "./guards";
import { flowResult, reachCount } from "./segment";
import { PREDICT_FLOWS, PREDICT_RULES, type PredictRuleId, TOUCH_FLOWS, TOUCH_RULES } from "./segment-scenes";

type CalcInput = Record<string, unknown>;

function oneOf<T extends string>(input: CalcInput, key: string, allowed: readonly T[]): T {
  const v = input[key];
  if (!(allowed as readonly unknown[]).includes(v)) throw new TypeError(`${key} は ${allowed.join("・")}`);
  return v as T;
}

function ids(input: CalcInput, allowed: readonly string[]): string[] {
  const v = input.rules;
  if (!Array.isArray(v) || !v.every((x) => allowed.includes(x)))
    throw new TypeError(`rules は ${allowed.join("・")} の配列で書いてください`);
  return v as string[];
}

function guards(input: CalcInput): GuardSet {
  const g = { gateway: true, network: true, device: true };
  for (const k of GUARDS) if (input[k] === false) g[k] = false;
  return g;
}

const PREDICT_IDS = Object.keys(PREDICT_RULES) as PredictRuleId[];
const TOUCH_IDS = TOUCH_RULES.map((r) => r.id);

export const THEME8_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 8-4: where a write (or read) stops; a guard is in place unless set to false. */
  guard_stop: (input) => {
    const a: WriteAttempt = {
      from: oneOf(input, "from", ["gw-program", "gw-machine", "other-machine"] as const),
      user: oneOf(input, "user", ["gateway", "admin"] as const),
      op: oneOf(input, "op", ["read", "write"] as const),
    };
    return stopAt(a, guards(input));
  },
  /** 8-5 予想: how many of ア〜オ reach the other end with these rule lines. */
  seg_predict_count: (input) =>
    reachCount(
      ids(input, PREDICT_IDS).map((k) => PREDICT_RULES[k as PredictRuleId]),
      PREDICT_FLOWS,
    ),
  /** 8-5 触る: how connection `flow` fares with these rule lines. */
  seg_touch_result: (input) => {
    const on = ids(input, TOUCH_IDS);
    const f = TOUCH_FLOWS.find((x) => x.id === input.flow);
    if (!f) throw new TypeError(`flow は ${TOUCH_FLOWS.map((x) => x.id).join("・")}`);
    return flowResult(
      f,
      TOUCH_RULES.filter((r) => on.includes(r.id)),
      TOUCH_FLOWS,
    );
  },
};
