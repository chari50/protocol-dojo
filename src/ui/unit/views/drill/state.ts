import { learnedTermIds } from "../../../../core/glossary";
import type { LearnerEvent } from "../../../../core/log";

/**
 * State shared by every drill unit (1-5, 1-6, 1-7), computed from the learner log each
 * render (nothing else is stored). Only events since the unit was last started count, so
 * a second attempt starts fresh with the next version. Payloads are read defensively:
 * an imported log may hold anything.
 */
export interface DrillVariant {
  id: string;
  /** Kept back for spaced review; never shown while learning. */
  holdout?: boolean;
}

export interface DrillState<V extends DrillVariant> {
  attempt: number;
  variant: V;
  prediction: { choice: number; sure: boolean } | null;
  /** The sim's own sim_action payloads since the start, oldest first. */
  actions: Record<string, unknown>[];
  /** Indexes of claims tapped and judged right (i.e. not the wrong one). */
  checkedOk: number[];
  /** Whole-answer buttons pressed: "missing" | "undecidable". */
  wholeTried: string[];
  /** The wrong claim was found and the correct instruction is shown. */
  fixed: boolean;
  wrongAnswers: number;
  /** The unit's term is in the glossary (added in this or any earlier attempt). */
  termAdded: boolean;
}

/** The first attempt uses the first learning version; later attempts rotate. */
export function variantForAttempt<V extends DrillVariant>(variants: readonly V[], attempt: number): V {
  const list = variants.filter((v) => !v.holdout);
  if (!list.length) throw new Error("drill: no learning variant");
  return list[Math.max(0, attempt - 1) % list.length] as V;
}

/** "0", "1", ... → 0, 1, ...; anything else → null. */
export function indexOf(v: unknown): number | null {
  if (typeof v === "number" && Number.isInteger(v) && v >= 0) return v;
  if (typeof v === "string" && /^\d{1,3}$/.test(v)) return Number.parseInt(v, 10);
  return null;
}

export function drillState<V extends DrillVariant>(
  events: readonly LearnerEvent[],
  unitId: string,
  variants: readonly V[],
  termId: string,
): DrillState<V> {
  let attempt = 0;
  let since = 0;
  events.forEach((e, i) => {
    if (e.unit_id === unitId && e.type === "unit_started") {
      attempt += 1;
      since = i;
    }
  });
  const s: DrillState<V> = {
    attempt,
    variant: variantForAttempt(variants, attempt),
    prediction: null,
    actions: [],
    checkedOk: [],
    wholeTried: [],
    fixed: false,
    wrongAnswers: 0,
    termAdded: learnedTermIds(events).includes(termId),
  };
  for (const e of events.slice(since)) {
    if (e.unit_id !== unitId) continue;
    if (e.type === "unit_completed") break;
    const p = e.payload && typeof e.payload === "object" ? e.payload : {};
    if (e.type === "prediction" && s.prediction === null) {
      const choice = indexOf(p.choice);
      if (choice !== null) s.prediction = { choice, sure: p.sure === true };
    } else if (e.type === "sim_action" && typeof p.action === "string" && p.action !== "next_preview") {
      s.actions.push(p);
    } else if (e.type === "check_answer") {
      const a = typeof p.answer === "string" ? p.answer : "";
      if (p.correct === true) s.fixed = true;
      else {
        s.wrongAnswers += 1;
        const m = /^statement-(\d+)$/.exec(a);
        if (m) {
          const n = Number.parseInt(m[1] ?? "", 10);
          if (!s.checkedOk.includes(n)) s.checkedOk.push(n);
        } else if (a && !s.wholeTried.includes(a)) s.wholeTried.push(a);
      }
    }
  }
  return s;
}
