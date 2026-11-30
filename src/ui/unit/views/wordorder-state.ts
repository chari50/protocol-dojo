import type { LearnerEvent } from "../../../core/log";
import type { WordOrder } from "../../../engine";
import { indexOf } from "./drill/state";
import { type Variant, variantForAttempt, WORD_ORDERS } from "./wordorder-variants";

/**
 * Everything the word-order view shows, computed from the learner log (nothing else is
 * stored). Only events since the unit was last started count, so a second attempt
 * starts fresh with the next version.
 */
export interface WordorderState {
  attempt: number;
  variant: Variant;
  prediction: { choice: number; sure: boolean } | null;
  /** Orders shown on the controller so far (the start order counts as seen). */
  seen: WordOrder[];
  order: WordOrder;
  found: boolean;
  /** Indexes of statements tapped and judged right (i.e. not the wrong one). */
  checkedOk: number[];
  /** Whole-answer buttons pressed: "missing" | "undecidable". */
  wholeTried: string[];
  /** The wrong statement was found and the correct instruction is shown. */
  fixed: boolean;
  wrongAnswers: number;
  /** Definition chips tried, in order. */
  chipsTried: number[];
  termAdded: boolean;
}

export const isWordOrder = (v: unknown): v is WordOrder =>
  typeof v === "string" && (WORD_ORDERS as readonly string[]).includes(v);

export function wordorderState(events: readonly LearnerEvent[], unitId: string): WordorderState {
  let attempt = 0;
  let since = 0;
  events.forEach((e, i) => {
    if (e.unit_id === unitId && e.type === "unit_started") {
      attempt += 1;
      since = i;
    }
  });
  const variant = variantForAttempt(attempt);
  const s: WordorderState = {
    attempt,
    variant,
    prediction: null,
    seen: [variant.startOrder],
    order: variant.startOrder,
    found: variant.decode(variant.startOrder).matches,
    checkedOk: [],
    wholeTried: [],
    fixed: false,
    wrongAnswers: 0,
    chipsTried: [],
    termAdded: false,
  };
  for (const e of events.slice(since)) {
    if (e.unit_id !== unitId) continue;
    const p = e.payload;
    if (e.type === "unit_completed") break;
    if (e.type === "prediction" && s.prediction === null) {
      const choice = indexOf(p.choice);
      if (choice !== null) s.prediction = { choice, sure: p.sure === true };
    } else if (e.type === "sim_action" && p.action === "order" && isWordOrder(p.order)) {
      s.order = p.order;
      if (!s.seen.includes(p.order)) s.seen.push(p.order);
      if (variant.decode(p.order).matches) s.found = true;
    } else if (e.type === "sim_action" && p.action === "chip" && typeof p.chip === "number") {
      if (!s.chipsTried.includes(p.chip)) s.chipsTried.push(p.chip);
    } else if (e.type === "check_answer") {
      const a = typeof p.answer === "string" ? p.answer : "";
      if (p.correct === true) s.fixed = true;
      else {
        s.wrongAnswers += 1;
        const m = /^statement-(\d+)$/.exec(a);
        if (m) {
          const n = Number(m[1]);
          if (!s.checkedOk.includes(n)) s.checkedOk.push(n);
        } else if (!s.wholeTried.includes(a)) s.wholeTried.push(a);
      }
    } else if (e.type === "term_added") {
      s.termAdded = true;
    }
  }
  return s;
}

/** 「次へ」 on the touch step: the right order was found, or all four were tried. */
export function canLeaveTouch(s: WordorderState): boolean {
  return s.found || s.seen.length === WORD_ORDERS.length;
}

export function nextOrder(current: WordOrder, dir: 1 | -1): WordOrder {
  const i = WORD_ORDERS.indexOf(current);
  const n = WORD_ORDERS.length;
  return WORD_ORDERS[(i + dir + n) % n] as WordOrder;
}
