import { describe, expect, it } from "vitest";
import { type LearnerEvent, type NewEvent, SCHEMA_V } from "../log";
import { localDaysSince, nextStep, openedSegments, stepUnit, totals, type UnitRef } from "./next-step";

const U = (id: string, theme: number, extra: Partial<UnitRef> = {}): UnitRef => ({
  id,
  theme,
  required: true,
  hidden: false,
  ...extra,
});
const UNITS: UnitRef[] = [U("sample", 0, { hidden: true }), U("1-1", 1), U("1-2", 1), U("1-3", 1)];

let n = 0;
function ev(e: NewEvent, ts: string, tz = "Asia/Tokyo"): LearnerEvent {
  n += 1;
  return {
    schema_v: SCHEMA_V,
    event_id: `e${n}`,
    device_id: "d",
    seq: n,
    unit_id: e.unit_id ?? null,
    item_id: null,
    variant_id: null,
    content_ver: null,
    type: e.type,
    payload: e.payload ?? {},
    device_ts: ts,
    tz,
  };
}
const NOW = new Date("2026-11-30T12:00:00+09:00");
const T = (h: number) => `2026-11-30T${String(h).padStart(2, "0")}:00:00.000+09:00`;
const done = (id: string, ts: string, payload: Record<string, unknown> = {}) => [
  ev({ type: "unit_started", unit_id: id }, ts),
  ev({ type: "unit_completed", unit_id: id, payload }, ts),
];

describe("nextStep", () => {
  it("(1) welcome_back when the last event is 3+ local days ago", () => {
    const events = [ev({ type: "unit_started", unit_id: "1-1" }, "2026-11-27T23:59:00.000+09:00")];
    const s = nextStep(events, UNITS, NOW);
    expect(s.kind).toBe("welcome_back");
    expect(s.kind === "welcome_back" && s.then.kind).toBe("resume");
    expect(stepUnit(s)?.id).toBe("1-1");
  });

  it("counts days in the event's time zone, not elapsed hours", () => {
    // 2026-11-28 00:30 in Tokyo is 59.5 hours before NOW but only 2 local days.
    const e = ev({ type: "quick_done" }, "2026-11-28T00:30:00.000+09:00");
    expect(localDaysSince(e, NOW)).toBe(2);
    expect(nextStep([e], UNITS, NOW).kind).not.toBe("welcome_back");
    // The same instant seen in UTC is 11-27, so in a UTC log it is 3 days.
    const u = ev({ type: "quick_done" }, "2026-11-27T15:30:00.000Z", "UTC");
    expect(localDaysSince(u, new Date("2026-11-30T01:00:00Z"))).toBe(3);
  });

  it("(2) resume an in-progress unit at its step", () => {
    const events = [
      ...done("1-1", T(8)),
      ev({ type: "unit_started", unit_id: "1-3" }, T(9)),
      ev({ type: "step_entered", unit_id: "1-3", payload: { step: 3 } }, T(9)),
    ];
    expect(nextStep(events, UNITS, NOW)).toEqual({ kind: "resume", unit: UNITS[3], step: 3 });
  });

  it("(3) the unit previewed by the last completed unit", () => {
    const events = [
      ...done("1-1", T(8)),
      ev({ type: "sim_action", unit_id: "1-1", payload: { next_preview_unit: "1-3" } }, T(8)),
    ];
    expect(nextStep(events, UNITS, NOW)).toEqual({ kind: "preview", unit: UNITS[3] });
    // payload on unit_completed works as well
    expect(nextStep(done("1-1", T(8), { next_preview_unit: "1-3" }), UNITS, NOW).kind).toBe("preview");
    // a previewed unit that is already completed is skipped
    const both = [...done("1-3", T(7)), ...done("1-1", T(8), { next_preview_unit: "1-3" })];
    expect(nextStep(both, UNITS, NOW)).toEqual({ kind: "next", unit: UNITS[2] });
  });

  it("(4) the next not-completed unit in recommended order, skipping hidden", () => {
    expect(nextStep([], UNITS, NOW)).toEqual({ kind: "next", unit: UNITS[1] });
    expect(nextStep(done("1-1", T(8)), UNITS, NOW)).toEqual({ kind: "next", unit: UNITS[2] });
  });

  it("(5) weekly_ai_error when every visible unit is completed", () => {
    const events = [...done("1-1", T(7)), ...done("1-2", T(8)), ...done("1-3", T(9))];
    expect(nextStep(events, UNITS, NOW)).toEqual({ kind: "weekly_ai_error" });
  });

  it("empty when only hidden units exist", () => {
    expect(nextStep([], [U("sample", 0, { hidden: true })], NOW)).toEqual({ kind: "empty" });
  });
});

describe("totals", () => {
  it("counts spotted, fixed and unique terms, and never decreases", () => {
    const stream = [
      ev({ type: "check_answer", payload: { answer: "a", correct: true } }, T(1)),
      ev({ type: "check_answer", payload: { answer: "b", correct: false } }, T(2)),
      ev({ type: "check_answer", payload: { answer: "c", correct: true, fixed: true } }, T(3)),
      ev({ type: "term_added", payload: { term_id: "T1", mode: "chip" } }, T(4)),
      ev({ type: "term_added", payload: { term_id: "T1", mode: "typed" } }, T(5)),
      ev({ type: "review_answer", payload: { correct: true } }, T(6)),
      ev({ type: "term_added", payload: { term_id: "T2", mode: "chip" } }, T(7)),
      ev({ type: "unit_completed", unit_id: "1-1" }, T(8)),
    ];
    let prev = { spotted: 0, fixed: 0, terms: 0 };
    for (let i = 1; i <= stream.length; i++) {
      const t = totals(stream.slice(0, i));
      expect(t.spotted).toBeGreaterThanOrEqual(prev.spotted);
      expect(t.fixed).toBeGreaterThanOrEqual(prev.fixed);
      expect(t.terms).toBeGreaterThanOrEqual(prev.terms);
      prev = t;
    }
    expect(prev).toEqual({ spotted: 2, fixed: 1, terms: 2 });
  });
});

describe("openedSegments", () => {
  it("opens a 区間 only when all of its themes are complete", () => {
    const units = [U("1-1", 1), U("2-1", 2), U("3-1", 3), U("4-1", 4)];
    expect(openedSegments([], units)).toEqual([false, false, false, false, false]);
    const events = [...done("1-1", T(1)), ...done("2-1", T(2))];
    expect(openedSegments(events, units)[0]).toBe(false);
    expect(openedSegments([...events, ...done("3-1", T(3))], units)[0]).toBe(true);
    expect(openedSegments(done("4-1", T(4)), units)[1]).toBe(true);
  });
});
