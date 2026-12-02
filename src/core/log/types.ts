/**
 * Learner log: the app's only persisted state. Everything else (progress, review
 * due dates, mastery, totals, nextStep) is computed from these events every time.
 * Events are append-only; merging two logs is a union by event_id.
 */
export const SCHEMA_V = 1 as const;

/** Known event types. Tickets add new ones here (never rename or remove). */
export type EventType =
  | "unit_started" // payload: {}
  | "step_entered" // payload: { step: 1|2|3|4 }
  | "prediction" // payload: { choice: string; sure: boolean }
  | "sim_action" // payload: free-form, owned by the unit's sim
  | "check_answer" // payload: { answer: string; correct: boolean; sure?: boolean }
  | "hint_used" // payload: { level: 1|2|3 }
  | "term_added" // payload: { term_id: string; mode: "chip" | "typed" | "summary" }
  | "unit_completed" // payload: {}
  | "review_answer" // payload: { correct: boolean; sure?: boolean } (more fields below)
  | "quick_done" // payload: {}
  | "trigger_set" // payload: { cue: string; label: string } (see src/ui/onboarding/cue.ts)
  | "trigger_skipped" // payload: {} — 「あとで決める」 on the cue picker after the first unit
  | "review_skipped" // payload: {} — the learner skipped おまけ after a unit
  // おかえり and ふりかえり (src/core/progress/reflection.ts)
  | "warmup_answer" // payload: like review_answer — おかえり's warm-up; never moves a schedule, ◐● or a total
  | "welcome_closed" // payload: {} — 「続ける」 on the おかえり screen
  | "reflection_done" // payload: { review: number; check: "own" | "sample" | "none" }
  | "reflection_skipped" // payload: {} — 「今回は見送る」 on the home; the next ふりかえり日 comes a week later
  | "ai_check" // payload: { source: "own" | "sample"; ids: string[] } — never the pasted text
  | "forecast_made" // payload: { theme: number; q: string; choice: number; sure: boolean }
  | "forecast_seen" // payload: { theme: number } — the learner has read the answer of that forecast
  // つまずきから戻る仕組み, 段階1 (curriculum 0-3). Recorded only: they never move a
  // concept's state, a schedule, ◐● or a total (looking a word up must cost nothing).
  | "primer_seen" // payload: { concept_id: string; from_unit: string; step: "predict" | "touch" | "check" | "term" } — a 前提カード opened from 「使う言葉」
  | "term_peeked" // payload: { term_id?: string; concept_id: string; step: … } — a dotted word in a unit's text tapped
  // つまずきから戻る仕組み, 段階2 (curriculum 0-3; src/core/progress/backtrack.ts). Recorded
  // only, like 段階1: they never move a concept's state, a schedule, ◐● or a total.
  | "backtrack_offered" // payload: { from_step: "check"; concepts: string[]; to_unit?: string } — words shown after a wrong 確認 answer; to_unit is the first unit link shown
  | "backtrack_taken"; // payload: { from_step: "check"; concept_id: string; to: "primer" | "unit"; to_unit?: string } — 「30秒で確かめる」 or 「1-7 へ」 followed

/*
 * Optional payload fields read by the home (src/core/progress/next-step.ts):
 * - check_answer.correct === true  → counts toward 「見抜いた誤り」.
 * - check_answer.fixed?: boolean   → true when the learner corrected the wrong claim;
 *                                    counts toward 「直した誤り」.
 * - check_answer.choice_index?: number → the 確認 list item chosen (from 0, file order,
 *                                    read with the event's content_ver). Older events only
 *                                    have `answer` ("statement-<n>" or a whole answer id);
 *                                    src/content/concepts.ts checkChoiceIndex reads both.
 * - unit_started.via?: "backtrack" and unit_started.return_to?: { unit_id: string; step: 1|2|3|4 }
 *                                    → the unit was opened from a 「戻る」 link (段階2); the
 *                                    band leads back to return_to. Nothing reads them for
 *                                    progress (returnTarget reads backtrack_taken).
 * - term_added.term_id             → distinct ids count toward 「用語」.
 * - unit_completed / sim_action: next_preview_unit?: string — the unit id shown as
 *   tomorrow's question. The home reads it from the latest such event of the unit
 *   completed last and suggests that unit next (unless it is already completed).
 *
 * Payload fields of review_answer read by src/core/progress/review.ts. unit_id is the
 * unit whose schedule moves, item_id the review_q id, variant_id the version shown.
 * - correct: boolean, sure?: boolean, hinted?: boolean (a hinted answer never earns ◐ or ●)
 * - item_unit?: string — the unit the question came from (another protocol's unit)
 * - axis?: string, protocol?: string — of the question shown (● needs another protocol)
 * - mode?: "extra" | "quick" | "reflection", due?: boolean
 * warmup_answer has the same payload with mode: "warmup"; nothing reads it for progress.
 * quick_done payload (optional): { review?: boolean; term_id?: string }
 */

export interface LearnerEvent {
  schema_v: typeof SCHEMA_V;
  /** Globally unique (device_id + seq is enough, but a random id survives copy/paste of devices). */
  event_id: string;
  device_id: string;
  /** Monotonic per device. */
  seq: number;
  unit_id: string | null;
  item_id: string | null;
  variant_id: string | null;
  content_ver: number | null;
  type: EventType;
  payload: Record<string, unknown>;
  /** ISO 8601 with offset, from the device clock. */
  device_ts: string;
  /** IANA time zone, e.g. "Asia/Tokyo". Dates are counted in this zone. */
  tz: string;
}

/** What callers pass to append(); the store fills in ids, clock and device. */
export type NewEvent = Pick<LearnerEvent, "type"> &
  Partial<Pick<LearnerEvent, "unit_id" | "item_id" | "variant_id" | "content_ver" | "payload">>;
