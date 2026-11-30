import type { LearnerEvent } from "../log";

/**
 * Spaced review and mastery (習熟), computed from the learner log every time.
 * Nothing here is stored: the schedule, the questions offered today and the
 * ○◐● marks all come from the events plus the units' frontmatter.
 *
 * - A unit enters review when it is first completed; its first review is due the
 *   next local day. Each correct answer given on or after the due day moves it to
 *   the next interval (1 → 3 → 7 → 21 days); after the 21-day review it is done.
 * - A wrong answer (sure or not) brings it back to the next day.
 * - At most REVIEWS_PER_DAY review answers a day: due units are offered oldest-due first.
 * - From the 7-day review on, the question is the held-back version (holdout) or a
 *   question of the same axis in another protocol.
 */

/** Days between reviews: learned → +1 → +3 → +7 → +21 → done. */
export const INTERVALS = [1, 3, 7, 21] as const;
export const REVIEWS_PER_DAY = 2;

/** What review needs from a unit's frontmatter (see src/content/schema.ts). */
export interface ReviewUnitRef {
  id: string;
  hidden: boolean;
  review_q: readonly string[];
  axis?: string;
  protocol?: string;
  variants?: readonly { id: string; holdout?: boolean; protocol?: string }[];
}

export type Mastery = "none" | "touched" | "recalled" | "transferred";

/** ○ 触った／◐ 1日後に自力で正解／● 7日後に別プロトコルで正解 */
export const MASTERY_MARKS: Record<Exclude<Mastery, "none">, { mark: string; label: string }> = {
  touched: { mark: "○", label: "触った" },
  recalled: { mark: "◐", label: "1日後に自力で正解" },
  transferred: { mark: "●", label: "7日後に別プロトコルで正解" },
};

/** One question to ask: which unit's schedule it moves, and which question/version to show. */
export interface ReviewItem {
  /** The unit whose schedule this answer moves (the event's unit_id). */
  unit_id: string;
  /** The unit the question comes from (differs for a question in another protocol). */
  item_unit: string;
  /** A review_q id of item_unit (the event's item_id). */
  q: string;
  /** A variant id of item_unit, or null when the unit declares none. */
  variant_id: string | null;
  axis: string;
  protocol: string | null;
  holdout: boolean;
  /** True if the unit is due today; false for an extra practice question (30秒 mode). */
  due: boolean;
  /** Review answers already given for unit_id (views use it to vary the order of choices). */
  attempt: number;
}

export interface UnitSchedule {
  unit_id: string;
  /** Local day number the unit was first completed. */
  learned_day: number;
  /** Correct reviews counted so far (0–4). */
  stage: number;
  /** Local day number the next review is due, or null when done. */
  due_day: number | null;
  /** Review answers given for this unit (any day). */
  attempts: number;
}

// ---------- local days ----------

const fmtCache = new Map<string, Intl.DateTimeFormat | null>();
function fmt(tz: string): Intl.DateTimeFormat | null {
  if (!fmtCache.has(tz)) {
    try {
      fmtCache.set(
        tz,
        new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }),
      );
    } catch {
      fmtCache.set(tz, null);
    }
  }
  return fmtCache.get(tz) ?? null;
}

/** Days since 1970-01-01 of the calendar date of `d` in `tz` (UTC for an unknown zone). */
export function localDay(d: Date, tz: string): number {
  const f = fmt(tz);
  const ymd = f ? f.format(d) : d.toISOString().slice(0, 10);
  return Math.round(Date.parse(`${ymd}T00:00:00Z`) / 86_400_000);
}

function eventDay(e: LearnerEvent): number {
  return localDay(new Date(e.device_ts), e.tz);
}

/** The zone "today" is counted in: the latest event's zone, else the device's. */
function zoneOf(events: readonly LearnerEvent[]): string {
  const last = sorted(events).at(-1);
  if (last && typeof last.tz === "string" && last.tz) return last.tz;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function today(events: readonly LearnerEvent[], now: Date): number {
  return localDay(now, zoneOf(events));
}

function sorted(events: readonly LearnerEvent[]): LearnerEvent[] {
  return events
    .map((e, i) => ({ e, i, t: Date.parse(e.device_ts) }))
    .sort((a, b) => (a.t === b.t ? a.i - b.i : a.t - b.t))
    .map((x) => x.e);
}

// ---------- reading payloads defensively ----------

const isTrue = (v: unknown) => v === true;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

const axisOf = (u: ReviewUnitRef) => u.axis ?? u.id;
const protocolOf = (u: ReviewUnitRef) => u.protocol ?? null;

// ---------- schedule ----------

/** The review schedule of every unit the learner has completed, keyed by unit id. */
export function schedules(
  events: readonly LearnerEvent[],
  units: readonly ReviewUnitRef[],
): Map<string, UnitSchedule> {
  const known = new Set(units.filter((u) => !u.hidden && u.review_q.length > 0).map((u) => u.id));
  const out = new Map<string, UnitSchedule>();
  for (const e of sorted(events)) {
    const id = e.unit_id;
    if (!id || !known.has(id)) continue;
    const day = eventDay(e);
    if (e.type === "unit_completed" && !out.has(id)) {
      out.set(id, { unit_id: id, learned_day: day, stage: 0, due_day: day + INTERVALS[0], attempts: 0 });
    } else if (e.type === "review_answer") {
      const s = out.get(id);
      if (!s) continue;
      s.attempts++;
      if (isTrue(e.payload.correct)) {
        // An early (not yet due) correct answer keeps the schedule as it is.
        if (s.due_day !== null && day >= s.due_day) {
          s.stage++;
          const next = INTERVALS[s.stage];
          s.due_day = next === undefined ? null : day + next;
        }
      } else {
        s.stage = 0;
        s.due_day = day + INTERVALS[0];
      }
    }
  }
  return out;
}

/** Review answers given on the local day `day`. */
function answersOn(events: readonly LearnerEvent[], day: number): LearnerEvent[] {
  return events.filter((e) => e.type === "review_answer" && eventDay(e) === day);
}

function pick<T>(list: readonly T[], n: number): T | undefined {
  return list.length ? list[((n % list.length) + list.length) % list.length] : undefined;
}

/** The question to ask for `unit` on its next review. */
export function chooseItem(
  unit: ReviewUnitRef,
  s: UnitSchedule,
  units: readonly ReviewUnitRef[],
  completed: ReadonlySet<string>,
  due: boolean,
): ReviewItem {
  const n = s.attempts;
  const variants = unit.variants ?? [];
  const learning = variants.filter((v) => !v.holdout);
  const holdout = variants.find((v) => v.holdout);
  const own = (v: { id: string; holdout?: boolean; protocol?: string } | undefined): ReviewItem => ({
    unit_id: unit.id,
    item_unit: unit.id,
    q: pick(unit.review_q, n) ?? unit.id,
    variant_id: v?.id ?? null,
    axis: axisOf(unit),
    protocol: v?.protocol ?? protocolOf(unit),
    holdout: Boolean(v?.holdout),
    due,
    attempt: n,
  });

  // A question on the same axis in another protocol: a version of this unit with its
  // own protocol, or a question of another unit the learner has completed.
  const cross = (): ReviewItem | undefined => {
    const p = protocolOf(unit);
    if (p === null) return undefined;
    const ownOther = variants.filter((v) => v.protocol && v.protocol !== p);
    const v = pick(ownOther, n);
    if (v) return own(v);
    const others = units.filter(
      (u) =>
        u.id !== unit.id &&
        !u.hidden &&
        completed.has(u.id) &&
        u.review_q.length > 0 &&
        axisOf(u) === axisOf(unit) &&
        protocolOf(u) !== null &&
        protocolOf(u) !== p,
    );
    const u = pick(others, n);
    if (!u) return undefined;
    const uv = u.variants ?? [];
    const w = uv.find((x) => x.holdout) ?? pick(uv, n);
    return {
      unit_id: unit.id,
      item_unit: u.id,
      q: pick(u.review_q, n) ?? u.id,
      variant_id: w?.id ?? null,
      axis: axisOf(u),
      protocol: w?.protocol ?? protocolOf(u),
      holdout: Boolean(w?.holdout),
      due,
      attempt: n,
    };
  };

  if (s.stage === 2) return cross() ?? own(holdout ?? pick(learning, n + 1));
  if (s.stage >= 3) return (holdout ? own(holdout) : undefined) ?? cross() ?? own(pick(learning, n + 1));
  // The unit itself showed the first learning version; reviews rotate from the next one.
  return own(pick(learning, n + 1) ?? holdout);
}

/**
 * The review questions to offer now, at most REVIEWS_PER_DAY minus the reviews
 * already answered today. Oldest due first; a unit answered today is not offered again.
 */
export function dueReviews(
  events: readonly LearnerEvent[],
  units: readonly ReviewUnitRef[],
  now: Date,
): ReviewItem[] {
  const day = today(events, now);
  const answered = answersOn(events, day);
  const room = Math.max(0, REVIEWS_PER_DAY - answered.length);
  if (!room) return [];
  const doneToday = new Set(answered.map((e) => e.unit_id));
  const sch = schedules(events, units);
  const completed = new Set(sch.keys());
  const byId = new Map(units.map((u) => [u.id, u]));
  return [...sch.values()]
    .filter((s) => s.due_day !== null && s.due_day <= day && !doneToday.has(s.unit_id))
    .sort((a, b) => (a.due_day ?? 0) - (b.due_day ?? 0) || a.learned_day - b.learned_day)
    .slice(0, room)
    .flatMap((s) => {
      const u = byId.get(s.unit_id);
      return u ? [chooseItem(u, s, units, completed, true)] : [];
    });
}

/**
 * Whether a review answer for `unitId` may still be recorded now: the day's
 * REVIEWS_PER_DAY are not used up and this unit was not answered today. Checked
 * against the current log right before appending, because another tab may have
 * answered since the question was shown.
 */
export function canRecordReview(events: readonly LearnerEvent[], unitId: string, now: Date): boolean {
  const answered = answersOn(events, today(events, now));
  return answered.length < REVIEWS_PER_DAY && !answered.some((e) => e.unit_id === unitId);
}

/**
 * The one review question of 30秒 mode: the first due one, else a practice question
 * of the unit whose review comes up next (null when nothing was learned yet, or the
 * day's REVIEWS_PER_DAY answers are already given).
 */
export function quickReview(
  events: readonly LearnerEvent[],
  units: readonly ReviewUnitRef[],
  now: Date,
): ReviewItem | null {
  const due = dueReviews(events, units, now)[0];
  if (due) return due;
  const day = today(events, now);
  const answered = answersOn(events, day);
  if (answered.length >= REVIEWS_PER_DAY) return null;
  const doneToday = new Set(answered.map((e) => e.unit_id));
  const sch = schedules(events, units);
  const completed = new Set(sch.keys());
  const s = [...sch.values()]
    .filter((x) => !doneToday.has(x.unit_id))
    .sort(
      (a, b) =>
        (a.due_day ?? Number.MAX_SAFE_INTEGER) - (b.due_day ?? Number.MAX_SAFE_INTEGER) ||
        b.learned_day - a.learned_day,
    )[0];
  const u = s && units.find((x) => x.id === s.unit_id);
  return s && u ? chooseItem(u, s, units, completed, false) : null;
}

// ---------- after a unit: おまけ ----------

/**
 * True when the learner has just finished a unit today (the latest event is a
 * unit_completed) and a review is due: the home then offers おまけ1問 before itself.
 */
export function extraPending(
  events: readonly LearnerEvent[],
  units: readonly ReviewUnitRef[],
  now: Date,
): boolean {
  const last = sorted(events).at(-1);
  if (last?.type !== "unit_completed") return false;
  if (eventDay(last) !== today(events, now)) return false;
  return dueReviews(events, units, now).length > 0;
}

// ---------- mastery ----------

/**
 * ○ the unit was touched; ◐ a correct answer without a hint on a later day (a review,
 * or the unit's 確認 when the unit is done again after completing it); ● a correct review answer without a hint, 7 or more
 * days after first touching the unit, to a question of the same axis in another protocol.
 */
export function mastery(events: readonly LearnerEvent[], unit: ReviewUnitRef): Mastery {
  const evs = sorted(events);
  const first = evs.find((e) => e.unit_id === unit.id);
  if (!first) return "none";
  const start = eventDay(first);
  const axis = axisOf(unit);
  const p = protocolOf(unit);

  let recalled = false;
  let hinted = false; // a hint was used in the current run of the unit
  let completed = false; // 確認 counts only when the unit is done again
  for (const e of evs) {
    const day = eventDay(e);
    if (e.type === "review_answer") {
      if (!isTrue(e.payload.correct) || isTrue(e.payload.hinted)) continue;
      const ep = str(e.payload.protocol);
      if (p !== null && ep !== null && ep !== p && str(e.payload.axis) === axis && day >= start + 7)
        return "transferred";
      if (e.unit_id === unit.id && day >= start + 1) recalled = true;
    }
    if (e.unit_id !== unit.id) continue;
    if (e.type === "unit_started") hinted = false;
    else if (e.type === "unit_completed") completed = true;
    else if (e.type === "hint_used") hinted = true;
    else if (
      e.type === "check_answer" &&
      completed &&
      isTrue(e.payload.correct) &&
      !hinted &&
      day >= start + 1
    )
      recalled = true;
  }
  return recalled ? "recalled" : "touched";
}
