import { courseOrder, unitRank } from "../../content/concepts";
import type { Unit } from "../../content/schema";
import type { LearnerEvent } from "../log";
import type { Step } from "./unit-step";

/**
 * つまずきから戻る仕組み 段階2 (curriculum 0-3, D-1): after a wrong 確認 answer, the
 * concepts of the chosen item (`choice_concepts`) are offered with a unit to go back to,
 * and a band on that unit leads back to the 確認 of the unit the learner came from.
 * Everything here is computed from the log and the content each time; nothing is stored.
 */

type TargetUnit = Pick<Unit, "id" | "hidden" | "teaches" | "introduces">;

/**
 * The unit to go back to for a concept: the first unit in course order that `teaches`
 * it and comes BEFORE `currentUnit`; failing that, the first earlier one that
 * `introduces` it. Null when no earlier unit has it (then only the 前提カード is shown:
 * 「戻る」 never points forward, D-1). The current unit itself is never returned.
 */
export function backtrackTarget(
  conceptId: string,
  currentUnit: string,
  units: readonly TargetUnit[],
): string | null {
  const here = unitRank(currentUnit);
  const before = courseOrder(units).filter((u) => u.id !== currentUnit && unitRank(u.id) < here);
  const hit =
    before.find((u) => u.teaches?.includes(conceptId)) ??
    before.find((u) => u.introduces?.includes(conceptId));
  return hit?.id ?? null;
}

/**
 * For a concept with no earlier unit: the first later unit (course order) that teaches,
 * failing that introduces, it — shown as 「あとで X で詳しく学びます」. Null when none.
 */
export function laterUnit(
  conceptId: string,
  currentUnit: string,
  units: readonly TargetUnit[],
): string | null {
  const here = unitRank(currentUnit);
  const after = courseOrder(units).filter((u) => u.id !== currentUnit && unitRank(u.id) > here);
  const hit =
    after.find((u) => u.teaches?.includes(conceptId)) ?? after.find((u) => u.introduces?.includes(conceptId));
  return hit?.id ?? null;
}

export interface BacktrackRow {
  concept_id: string;
  /** An earlier unit to go back to, or null (then only the 前提カード). */
  to_unit: string | null;
  /** When there is no earlier unit: the later unit that teaches it, for 「あとで X で…」. */
  later: string | null;
}

/** At most this many words are offered after one wrong answer. */
export const MAX_OFFERED = 2;

/**
 * What to offer after a wrong 確認 answer: the chosen item's `choice_concepts` as they
 * are (no guessing from other evidence; diagnose is 段階4), at most MAX_OFFERED, each
 * with its earlier unit. `choice` is the item's place in the 確認 list in the FILE (the
 * screen shuffles the order; events and choice_concepts use the file index).
 */
export function backtrackOffer(
  unit: Pick<Unit, "id" | "choice_concepts">,
  choice: number,
  units: readonly TargetUnit[],
): BacktrackRow[] {
  const concepts =
    unit.choice_concepts?.find((c) => c.step === "check" && c.choice === choice)?.concepts ?? [];
  return [...new Set(concepts)].slice(0, MAX_OFFERED).map((id) => {
    const to = backtrackTarget(id, unit.id, units);
    return { concept_id: id, to_unit: to, later: to ? null : laterUnit(id, unit.id, units) };
  });
}

/** Step names as recorded in `from_step` (the same words as primer_seen's `step`). */
const STEP_OF: Readonly<Record<string, Step>> = { predict: 1, touch: 2, check: 3, term: 4 };

export interface ReturnTarget {
  /** The unit the learner came from (the backtrack_taken event's unit). */
  unit_id: string;
  /** The step to reopen there (3 = 確認). */
  step: Step;
  /** The unit the learner went back to: the band 「1-9 の確認に戻る」 is shown there. */
  back_unit: string;
}

/**
 * The 「◯-◯ の確認に戻る」 band. Reads the latest `backtrack_taken` that went to a unit
 * (a look at the 前提カード does not leave the unit, so it never replaces it). The band
 * is gone once, after it, the original unit is completed (nothing left to return to) or
 * the back-target unit is completed (the return has happened: completing it opens the
 * original unit at the same step). Payloads are read defensively (imports).
 */
export function returnTarget(events: readonly LearnerEvent[]): ReturnTarget | null {
  let found: ReturnTarget | null = null;
  let at = -1;
  events.forEach((e, i) => {
    if (e.type !== "backtrack_taken" || !e.unit_id) return;
    const p = e.payload ?? {};
    if (p.to !== "unit" || typeof p.to_unit !== "string" || p.to_unit === e.unit_id) return;
    const step = typeof p.from_step === "string" ? (STEP_OF[p.from_step] ?? 3) : 3;
    found = { unit_id: e.unit_id, step, back_unit: p.to_unit };
    at = i;
  });
  const t = found as ReturnTarget | null;
  if (!t) return null;
  for (const e of events.slice(at + 1)) {
    if (e.type === "unit_completed" && (e.unit_id === t.unit_id || e.unit_id === t.back_unit)) return null;
  }
  return t;
}
