/**
 * Registry of calculations, keyed by calc name. The content checker
 * (`npm run check:content`, src/content/checks.ts) uses it to recompute every
 * entry of a unit's `computed:` frontmatter list, and calcs.test.ts replays
 * every TEST_VECTORS entry whose `calc` is registered here.
 *
 * Convention for adding a calculation (e.g. #3 adds wordorder.ts):
 *   1. Write the pure function in its own file (src/engine/<name>.ts).
 *   2. Add one entry to CALCS below: `<name>: (input) => <name>(...input...)`.
 *      The key is the same string used as `calc` in TEST_VECTORS and in a
 *      unit's `computed:` list. The adapter takes the plain YAML/JSON input
 *      object and returns the number or string the learner is shown.
 * A calc that is not registered here is reported as "not checked" (a warning),
 * never as a failure.
 */
import { READING_CALCS } from "./reading-calcs";

export type CalcInput = Record<string, unknown>;
export type CalcFn = (input: CalcInput) => number | string;

export const CALCS: Readonly<Record<string, CalcFn>> = {
  ...READING_CALCS,
};

/** Default relative tolerance when none is given (absorbs float printing only). */
export const DEFAULT_TOLERANCE = 1e-9;

/** Whether a computed value agrees with the stated one. Numbers: relative error ≤ tolerance. */
export function valuesAgree(
  actual: number | string,
  expected: number | string,
  tolerance = DEFAULT_TOLERANCE,
): boolean {
  if (typeof actual === "number" && typeof expected === "number") {
    if (Number.isNaN(actual) || Number.isNaN(expected)) return Number.isNaN(actual) && Number.isNaN(expected);
    if (actual === expected) return true;
    if (!Number.isFinite(actual) || !Number.isFinite(expected)) return false;
    const scale = Math.max(Math.abs(actual), Math.abs(expected));
    return Math.abs(actual - expected) <= tolerance * scale;
  }
  return String(actual) === String(expected);
}
