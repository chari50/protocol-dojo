import { learnedTermIds } from "../../../core/glossary";
import type { LearnerEvent } from "../../../core/log";

/**
 * What a theme-2 view shows, computed from the learner log (nothing else is stored).
 * Only events since the unit was last started count, so a later attempt starts fresh
 * with the next version. Payloads are read defensively: a wrong type is ignored.
 */
export interface ReadingVariant {
  id: string;
  holdout?: boolean;
}

export interface ReadingState<V extends ReadingVariant> {
  attempt: number;
  variant: V;
  prediction: { choice: number; sure: boolean } | null;
  /** The knob's current setting. */
  knob: number;
  /** Settings shown so far, in the order first seen (the start setting counts as seen). */
  seen: number[];
  /**
   * The learner's guess per knob setting, for sims that ask one before showing the
   * result (2-2). Keyed by the setting; the first guess for a setting counts.
   */
  guesses: Record<number, string>;
  /** Indexes of statements tapped and judged right (i.e. not the wrong one). */
  checkedOk: number[];
  /** The wrong statement was found and the correct instruction is shown. */
  fixed: boolean;
  wrongAnswers: number;
  /** The unit's term is in the glossary (added now or earlier). */
  termAdded: boolean;
}

export interface ReadingConfig<V extends ReadingVariant> {
  variants: readonly V[];
  options: readonly number[];
  start: (v: V) => number;
  termId: string;
}

/** The first attempt uses the first learning version; later attempts rotate through them. */
export function variantForAttempt<V extends ReadingVariant>(variants: readonly V[], attempt: number): V {
  const list = variants.filter((v) => !v.holdout);
  const pool = list.length ? list : variants;
  return pool[Math.max(0, attempt - 1) % pool.length] as V;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function readingState<V extends ReadingVariant>(
  events: readonly LearnerEvent[],
  unitId: string,
  cfg: ReadingConfig<V>,
): ReadingState<V> {
  let attempt = 0;
  let since = 0;
  events.forEach((e, i) => {
    if (e.unit_id === unitId && e.type === "unit_started") {
      attempt += 1;
      since = i;
    }
  });
  const variant = variantForAttempt(cfg.variants, attempt);
  const start = cfg.start(variant);
  const s: ReadingState<V> = {
    attempt,
    variant,
    prediction: null,
    knob: start,
    seen: [start],
    guesses: {},
    checkedOk: [],
    fixed: false,
    wrongAnswers: 0,
    termAdded: learnedTermIds(events).includes(cfg.termId),
  };
  for (const e of events.slice(since)) {
    if (e.unit_id !== unitId) continue;
    if (e.type === "unit_completed") break;
    const p = e.payload ?? {};
    if (e.type === "prediction" && s.prediction === null) {
      const choice =
        typeof p.choice === "string" && /^\d+$/.test(p.choice) ? Number(p.choice) : num(p.choice);
      if (choice !== null) s.prediction = { choice, sure: p.sure === true };
    } else if (e.type === "sim_action" && p.action === "guess") {
      const k = num(p.knob);
      if (k !== null && cfg.options.includes(k) && typeof p.guess === "string" && !(k in s.guesses))
        s.guesses[k] = p.guess;
    } else if (e.type === "sim_action" && p.action === "knob") {
      const v = num(p.value);
      if (v !== null && cfg.options.includes(v)) {
        s.knob = v;
        if (!s.seen.includes(v)) s.seen.push(v);
      }
    } else if (e.type === "check_answer") {
      if (p.correct === true) s.fixed = true;
      else {
        s.wrongAnswers += 1;
        const m = typeof p.answer === "string" ? /^statement-(\d+)$/.exec(p.answer) : null;
        if (m) {
          const n = Number(m[1]);
          if (!s.checkedOk.includes(n)) s.checkedOk.push(n);
        }
      }
    }
  }
  return s;
}

/** The setting one step before or after `current` (clamped at the ends). */
export function stepKnob(options: readonly number[], current: number, dir: 1 | -1): number {
  const i = options.indexOf(current);
  const j = Math.max(0, Math.min(options.length - 1, Math.max(0, i) + dir));
  return options[j] as number;
}
