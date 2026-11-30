import type { LearnerEvent } from "../log";
import { currentStep, isInProgress, type Step } from "./unit-step";

/** The unit fields nextStep() needs. `units` is passed in recommended order. */
export interface UnitRef {
  id: string;
  theme: number;
  required: boolean;
  hidden: boolean;
}

export type NextStep<U extends UnitRef = UnitRef> =
  /** The last event is 3 or more local days old. `then` is what comes after the welcome. */
  | { kind: "welcome_back"; then: NextStep<U> }
  /** A unit was started and not completed. */
  | { kind: "resume"; unit: U; step: Step }
  /** The unit the last completed unit previewed as tomorrow's question. */
  | { kind: "preview"; unit: U }
  /** The first not-completed unit in recommended order. */
  | { kind: "next"; unit: U }
  /** Every visible unit is completed. */
  | { kind: "weekly_ai_error" }
  /** No visible units exist yet (only hidden samples). */
  | { kind: "empty" };

export const WELCOME_BACK_DAYS = 3;

/** YYYY-MM-DD of `d` in `tz` (falls back to UTC for an unknown zone). */
function localDate(d: Date, tz: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/** Whole calendar days between the last event and now, both counted in the event's time zone. */
export function localDaysSince(event: LearnerEvent, now: Date): number {
  const a = Date.parse(`${localDate(new Date(event.device_ts), event.tz)}T00:00:00Z`);
  const b = Date.parse(`${localDate(now, event.tz)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

function lastEvent(events: readonly LearnerEvent[]): LearnerEvent | undefined {
  let last: LearnerEvent | undefined;
  for (const e of events) if (!last || Date.parse(e.device_ts) >= Date.parse(last.device_ts)) last = e;
  return last;
}

export function completedIds(events: readonly LearnerEvent[]): Set<string> {
  const done = new Set<string>();
  for (const e of events) if (e.type === "unit_completed" && e.unit_id) done.add(e.unit_id);
  return done;
}

/**
 * `next_preview_unit` from the latest unit_completed or sim_action event of the
 * unit completed last (see the payload notes in src/core/log/types.ts).
 */
export function previewedUnitId(events: readonly LearnerEvent[]): string | null {
  let lastDone: string | null = null;
  for (const e of events) if (e.type === "unit_completed" && e.unit_id) lastDone = e.unit_id;
  if (!lastDone) return null;
  let id: string | null = null;
  for (const e of events) {
    if (e.unit_id !== lastDone || (e.type !== "unit_completed" && e.type !== "sim_action")) continue;
    const v = e.payload.next_preview_unit;
    if (typeof v === "string" && v) id = v;
  }
  return id;
}

function withoutWelcome<U extends UnitRef>(
  events: readonly LearnerEvent[],
  units: readonly U[],
): NextStep<U> {
  const visible = units.filter((u) => !u.hidden);
  if (!visible.length) return { kind: "empty" };

  // (2) resume: the in-progress unit touched most recently
  let resume: U | undefined;
  let resumeAt = -1;
  for (const u of visible) {
    if (!isInProgress(events, u.id)) continue;
    let at = -1;
    for (const e of events) if (e.unit_id === u.id) at = Math.max(at, Date.parse(e.device_ts));
    if (at > resumeAt) {
      resume = u;
      resumeAt = at;
    }
  }
  if (resume) return { kind: "resume", unit: resume, step: currentStep(events, resume.id) };

  const done = completedIds(events);
  // (3) the unit previewed as tomorrow's question
  const pid = previewedUnitId(events);
  const previewed = pid ? visible.find((u) => u.id === pid) : undefined;
  if (previewed && !done.has(previewed.id)) return { kind: "preview", unit: previewed };

  // (4) next not-completed unit in recommended order
  const next = visible.find((u) => !done.has(u.id));
  if (next) return { kind: "next", unit: next };

  // (5) all done
  return { kind: "weekly_ai_error" };
}

/** What the home suggests next, in priority order. Pure: everything comes from the events. */
export function nextStep<U extends UnitRef>(
  events: readonly LearnerEvent[],
  units: readonly U[],
  now: Date,
): NextStep<U> {
  const then = withoutWelcome(events, units);
  const last = lastEvent(events);
  if (last && localDaysSince(last, now) >= WELCOME_BACK_DAYS) return { kind: "welcome_back", then };
  return then;
}

/** The unit a NextStep points at (following welcome_back), if any. */
export function stepUnit<U extends UnitRef>(s: NextStep<U>): U | null {
  if (s.kind === "welcome_back") return stepUnit(s.then);
  return s.kind === "resume" || s.kind === "preview" || s.kind === "next" ? s.unit : null;
}

export interface Totals {
  /** 見抜いた誤り: check_answer with payload.correct === true */
  spotted: number;
  /** 直した誤り: check_answer with payload.fixed === true */
  fixed: number;
  /** 用語: distinct payload.term_id over term_added */
  terms: number;
}

/** Never-decreasing totals: adding events can only keep or raise each number. */
export function totals(events: readonly LearnerEvent[]): Totals {
  let spotted = 0;
  let fixed = 0;
  const terms = new Set<string>();
  for (const e of events) {
    if (e.type === "check_answer") {
      if (e.payload.correct === true) spotted++;
      if (e.payload.fixed === true) fixed++;
    } else if (e.type === "term_added") {
      const t = e.payload.term_id;
      if (typeof t === "string" && t) terms.add(t);
    }
  }
  return { spotted, fixed, terms: terms.size };
}

/**
 * The 5 区間 on the home illustration, and which themes open each one.
 * A 区間 is 開通 when all of its themes are complete.
 */
export const SEGMENT_THEMES: readonly (readonly number[])[] = [[1, 2, 3], [4], [5], [6], [7, 8]];

/** A theme is complete when it has at least one visible required unit and all of them are completed. */
export function themeComplete(
  events: readonly LearnerEvent[],
  units: readonly UnitRef[],
  theme: number,
): boolean {
  const req = units.filter((u) => !u.hidden && u.required && u.theme === theme);
  if (!req.length) return false;
  const done = completedIds(events);
  return req.every((u) => done.has(u.id));
}

export function openedSegments(events: readonly LearnerEvent[], units: readonly UnitRef[]): boolean[] {
  return SEGMENT_THEMES.map((ths) => ths.every((t) => themeComplete(events, units, t)));
}

/** 1-based 区間 that contains `theme`. */
export function segmentOfTheme(theme: number): number | null {
  const i = SEGMENT_THEMES.findIndex((ths) => ths.includes(theme));
  return i < 0 ? null : i + 1;
}
