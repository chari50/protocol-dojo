import { describe, expect, it } from "vitest";
import { valuesAgree } from "./calcs";
import { CALCS, TEST_VECTORS } from "./index";

describe("calc registry", () => {
  it("keys are lower-case names", () => {
    for (const name of Object.keys(CALCS)) expect(name).toMatch(/^[a-z][a-z0-9_-]*$/);
  });

  it("valuesAgree uses relative tolerance for numbers and exact match otherwise", () => {
    expect(valuesAgree(23.5, 23.5)).toBe(true);
    expect(valuesAgree(2.3579e-41, 2.35795e-41, 1e-3)).toBe(true);
    expect(valuesAgree(23.5, 23.6)).toBe(false);
    expect(valuesAgree(Number.POSITIVE_INFINITY, 23.5)).toBe(false);
    expect(valuesAgree(23.5, Number.NEGATIVE_INFINITY)).toBe(false);
    expect(valuesAgree(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY)).toBe(false);
    expect(valuesAgree(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)).toBe(true);
    expect(valuesAgree("40001", "40001")).toBe(true);
    expect(valuesAgree("40001", 40001)).toBe(true);
    expect(valuesAgree("ABCD", "CDAB")).toBe(false);
  });

  // Every registered calc must reproduce its fixed test vectors.
  for (const v of TEST_VECTORS) {
    const fn = CALCS[v.calc];
    if (!fn) continue;
    it(`reproduces ${v.id}`, () => {
      expect(valuesAgree(fn(v.input), v.expected, v.tolerance)).toBe(true);
    });
  }
});
