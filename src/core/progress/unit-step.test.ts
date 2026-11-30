import { describe, expect, it } from "vitest";
import { createLogStore } from "../log";
import { currentStep, isInProgress } from "./unit-step";

function store() {
  let t = Date.UTC(2026, 10, 30);
  let n = 0;
  return createLogStore({
    storage: null,
    now: () => {
      t += 1000;
      return new Date(t);
    },
    randomId: () => `e${++n}`,
  });
}

describe("unit step", () => {
  it("starts at 1 and resumes at the last step entered", () => {
    const s = store();
    expect(currentStep(s.all(), "1-1")).toBe(1);
    s.append({ type: "unit_started", unit_id: "1-1" });
    s.append({ type: "step_entered", unit_id: "1-1", payload: { step: 2 } });
    s.append({ type: "step_entered", unit_id: "1-1", payload: { step: 3 } });
    s.append({ type: "step_entered", unit_id: "1-2", payload: { step: 4 } });
    expect(currentStep(s.all(), "1-1")).toBe(3);
    expect(isInProgress(s.all(), "1-1")).toBe(true);
  });

  it("goes back to 1 after completion", () => {
    const s = store();
    s.append({ type: "unit_started", unit_id: "1-1" });
    s.append({ type: "step_entered", unit_id: "1-1", payload: { step: 4 } });
    s.append({ type: "unit_completed", unit_id: "1-1" });
    expect(currentStep(s.all(), "1-1")).toBe(1);
    expect(isInProgress(s.all(), "1-1")).toBe(false);
  });

  it("ignores malformed step payloads (e.g. from an imported file) instead of throwing", () => {
    const s = store();
    s.append({ type: "unit_started", unit_id: "1-1" });
    s.append({ type: "step_entered", unit_id: "1-1", payload: { step: 2 } });
    s.append({ type: "step_entered", unit_id: "1-1", payload: { step: { toString: null, valueOf: null } } });
    s.append({ type: "step_entered", unit_id: "1-1", payload: { step: "3" } });
    expect(currentStep(s.all(), "1-1")).toBe(2);
  });
});
