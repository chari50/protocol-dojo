import type { LearnerEvent } from "../log";

export type Step = 1 | 2 | 3 | 4;

/**
 * The step to resume a unit at: the last step entered since the unit was last
 * started, or 1 if it was never started or has been completed since.
 */
export function currentStep(events: readonly LearnerEvent[], unitId: string): Step {
  let step: Step = 1;
  for (const e of events) {
    if (e.unit_id !== unitId) continue;
    if (e.type === "unit_started" || e.type === "unit_completed") step = 1;
    else if (e.type === "step_entered") {
      // Payloads come from storage, other tabs and imports: read them defensively.
      const s = e.payload.step;
      if (s === 1 || s === 2 || s === 3 || s === 4) step = s;
    }
  }
  return step;
}

/** True if the unit was started and is not yet completed (used for 「続きから」). */
export function isInProgress(events: readonly LearnerEvent[], unitId: string): boolean {
  let open = false;
  for (const e of events) {
    if (e.unit_id !== unitId) continue;
    if (e.type === "unit_started") open = true;
    else if (e.type === "unit_completed") open = false;
  }
  return open;
}
