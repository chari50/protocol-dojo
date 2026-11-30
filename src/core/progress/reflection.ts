import type { LearnerEvent } from "../log";
import {
  chooseItem,
  dueReviews,
  localDay,
  REVIEWS_PER_DAY,
  type ReviewItem,
  type ReviewUnitRef,
  schedules,
  today,
} from "./review";

/**
 * ふりかえり日 and おかえり, computed from the learner log every time (nothing stored).
 *
 * - ふりかえり日 comes once a week: 7 local days after the first unit was completed,
 *   then 7 local days after the last ふりかえり was done or put off. It is not a unit.
 * - おかえり (nextStep's welcome_back) opens with a warm-up question that never counts:
 *   a concept the learner once answered correctly, asked in another protocol's scene
 *   when one has been learned, else in another version of the same unit.
 * - 次のテーマの予想: answered on the ふりかえり日, its answer is shown from the next
 *   local day on until the learner has read it.
 *
 * No function here returns a number of days away or a count of things left undone.
 */

export const REFLECTION_EVERY_DAYS = 7;

/** The unit fields this module needs. */
export interface ReflectionUnitRef extends ReviewUnitRef {
  theme: number;
}

const eventDay = (e: LearnerEvent) => localDay(new Date(e.device_ts), e.tz);
const isTrue = (v: unknown) => v === true;
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

function sorted(events: readonly LearnerEvent[]): LearnerEvent[] {
  return events
    .map((e, i) => ({ e, i, t: Date.parse(e.device_ts) }))
    .sort((a, b) => (a.t === b.t ? a.i - b.i : a.t - b.t))
    .map((x) => x.e);
}

/** Units that count as learning (not the intro, not hidden samples). */
function learningIds(units: readonly ReflectionUnitRef[]): Set<string> {
  return new Set(units.filter((u) => !u.hidden && u.theme >= 1).map((u) => u.id));
}

// ---------- ふりかえり日 ----------

/** The local day the weekly cycle counts from, or null before the first unit is completed. */
function anchorDay(events: readonly LearnerEvent[], units: readonly ReflectionUnitRef[]): number | null {
  const ids = learningIds(units);
  let first: number | null = null;
  let last: number | null = null;
  for (const e of sorted(events)) {
    if (first === null && e.type === "unit_completed" && e.unit_id && ids.has(e.unit_id)) first = eventDay(e);
    if (e.type === "reflection_done" || e.type === "reflection_skipped") last = eventDay(e);
  }
  return last ?? first;
}

/** True on a ふりかえり日: a week (in local days) since the last one, or since the first unit. */
export function reflectionDue(
  events: readonly LearnerEvent[],
  units: readonly ReflectionUnitRef[],
  now: Date,
): boolean {
  const a = anchorDay(events, units);
  return a !== null && today(events, now) >= a + REFLECTION_EVERY_DAYS;
}

/** True when at least one learning unit is completed (the ふりかえり has something to look back on). */
export function canReflect(events: readonly LearnerEvent[], units: readonly ReflectionUnitRef[]): boolean {
  return anchorDay(events, units) !== null;
}

/**
 * 混ぜた復習: up to `n` review questions on different concept axes. Due ones come
 * first; the rest are practice questions (due: false) from other completed units.
 * The day's REVIEWS_PER_DAY still applies, so this may return fewer (or none).
 */
export function mixedReview(
  events: readonly LearnerEvent[],
  units: readonly ReflectionUnitRef[],
  now: Date,
  n = 2,
): ReviewItem[] {
  const day = today(events, now);
  const answered = events.filter((e) => e.type === "review_answer" && eventDay(e) === day);
  const room = Math.min(n, Math.max(0, REVIEWS_PER_DAY - answered.length));
  if (!room) return [];
  const out: ReviewItem[] = [];
  const axes = new Set<string>();
  for (const it of dueReviews(events, units, now)) {
    if (out.length >= room || axes.has(it.axis)) continue;
    out.push(it);
    axes.add(it.axis);
  }
  const used = new Set([...answered.map((e) => e.unit_id), ...out.map((i) => i.unit_id)]);
  const sch = schedules(events, units);
  const completed = new Set(sch.keys());
  const byId = new Map(units.map((u) => [u.id, u]));
  const rest = [...sch.values()]
    .filter((s) => !used.has(s.unit_id))
    // the one reviewed soonest first; done units last; older learning first
    .sort(
      (a, b) =>
        (a.due_day ?? Number.MAX_SAFE_INTEGER) - (b.due_day ?? Number.MAX_SAFE_INTEGER) ||
        a.learned_day - b.learned_day,
    );
  // Two passes: first only new axes (that is what 混ぜた means), then anything left.
  for (const pass of [true, false]) {
    for (const s of rest) {
      if (out.length >= room) break;
      const u = byId.get(s.unit_id);
      if (!u || out.some((i) => i.unit_id === u.id)) continue;
      const item = chooseItem(u, s, units, completed, false);
      if (pass && axes.has(item.axis)) continue;
      out.push(item);
      axes.add(item.axis);
    }
  }
  return out;
}

// ---------- おかえり: the warm-up ----------

/**
 * The warm-up question of おかえり, or null when nothing was answered correctly yet.
 * The concept is the one whose last correct answer is the oldest; the scene is a
 * completed unit of the same axis in another protocol when there is one, otherwise
 * another learning version of the same unit. Holdout versions are never used, so they
 * stay unseen for review.
 */
export function warmupItem(
  events: readonly LearnerEvent[],
  units: readonly ReflectionUnitRef[],
): ReviewItem | null {
  const ids = learningIds(units);
  const lastRight = new Map<string, number>();
  const completed = new Set<string>();
  for (const e of sorted(events)) {
    const id = e.unit_id;
    if (!id || !ids.has(id)) continue;
    if (e.type === "unit_completed") completed.add(id);
    if ((e.type === "check_answer" || e.type === "review_answer") && isTrue(e.payload.correct))
      lastRight.set(id, Date.parse(e.device_ts));
  }
  const byId = new Map(units.map((u) => [u.id, u]));
  const axisOf = (u: ReviewUnitRef) => u.axis ?? u.id;
  const n = events.filter((e) => e.type === "warmup_answer").length;
  const pick = <T>(list: readonly T[], k: number): T | undefined =>
    list.length ? list[k % list.length] : undefined;

  const others = (u: ReflectionUnitRef) =>
    units.filter(
      (o) =>
        o.id !== u.id &&
        ids.has(o.id) &&
        completed.has(o.id) &&
        o.review_q.length > 0 &&
        axisOf(o) === axisOf(u) &&
        o.protocol !== undefined &&
        u.protocol !== undefined &&
        o.protocol !== u.protocol,
    );
  const candidates = [...lastRight.entries()]
    .map(([id, t]) => ({ u: byId.get(id), t }))
    .filter((c): c is { u: ReflectionUnitRef; t: number } => Boolean(c.u?.review_q.length))
    // a concept with a scene in another protocol first, then the one answered longest ago
    .sort((a, b) => Number(others(b.u).length > 0) - Number(others(a.u).length > 0) || a.t - b.t);
  const c = candidates[0];
  if (!c) return null;
  const u = c.u;
  const scene = pick(others(u), n) ?? u;
  const learning = (scene.variants ?? []).filter((v) => !v.holdout);
  // In the unit itself, skip the first version (the one the unit showed first).
  const v = scene === u ? pick(learning, n + 1) : pick(learning, n);
  return {
    unit_id: u.id,
    item_unit: scene.id,
    q: pick(scene.review_q, n) ?? scene.id,
    variant_id: v?.id ?? null,
    axis: axisOf(scene),
    protocol: v?.protocol ?? scene.protocol ?? null,
    holdout: false,
    due: false,
    attempt: n,
  };
}

// ---------- 次のテーマの予想 ----------

export interface Forecast {
  theme: number;
  q: string;
  choice: number;
  sure: boolean;
}

function readForecast(e: LearnerEvent): Forecast | null {
  const { theme, q, choice, sure } = e.payload;
  if (typeof theme !== "number" || !Number.isInteger(theme)) return null;
  if (typeof choice !== "number" || !Number.isInteger(choice) || choice < 0) return null;
  const qid = str(q);
  if (!qid) return null;
  return { theme, q: qid, choice, sure: isTrue(sure) };
}

/**
 * The forecast whose answer can be shown now: made on an earlier local day than today
 * and not yet read (no forecast_seen for its theme after it). Null otherwise.
 */
export function forecastToReveal(events: readonly LearnerEvent[], now: Date): Forecast | null {
  let found: { f: Forecast; day: number } | null = null;
  for (const e of sorted(events)) {
    if (e.type === "forecast_made") {
      const f = readForecast(e);
      if (f) found = { f, day: eventDay(e) };
    } else if (e.type === "forecast_seen" && found && e.payload.theme === found.f.theme) found = null;
  }
  if (!found) return null;
  return found.day < today(events, now) ? found.f : null;
}

/** True when a forecast was made today (its answer comes on a later day). */
export function forecastMadeToday(events: readonly LearnerEvent[], now: Date): boolean {
  const day = today(events, now);
  return events.some((e) => e.type === "forecast_made" && eventDay(e) === day);
}

/**
 * The theme after the one the learner is in: one past the highest theme with a
 * completed unit (theme 2 before any unit), or null after the last theme.
 */
export function nextTheme(
  events: readonly LearnerEvent[],
  units: readonly ReflectionUnitRef[],
): number | null {
  const byId = new Map(units.map((u) => [u.id, u]));
  const ids = learningIds(units);
  let top = 1;
  for (const e of events) {
    if (e.type !== "unit_completed" || !e.unit_id || !ids.has(e.unit_id)) continue;
    top = Math.max(top, byId.get(e.unit_id)?.theme ?? 1);
  }
  return top >= 8 ? null : top + 1;
}
