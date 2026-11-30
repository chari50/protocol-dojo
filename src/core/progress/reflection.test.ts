import { describe, expect, it } from "vitest";
import { type LearnerEvent, SCHEMA_V } from "../log";
import { nextStep } from "./next-step";
import {
  forecastMadeToday,
  forecastToReveal,
  mixedReview,
  nextTheme,
  REFLECTION_EVERY_DAYS,
  type ReflectionUnitRef,
  reflectionDue,
  warmupItem,
} from "./reflection";
import { REVIEWS_PER_DAY } from "./review";

let n = 0;
function ev(
  type: LearnerEvent["type"],
  unit_id: string | null,
  ts: string,
  payload: Record<string, unknown> = {},
  tz = "Asia/Tokyo",
): LearnerEvent {
  n++;
  return {
    schema_v: SCHEMA_V,
    event_id: `e${n}`,
    device_id: "d",
    seq: n,
    unit_id,
    item_id: null,
    variant_id: null,
    content_ver: 1,
    type,
    payload,
    device_ts: ts,
    tz,
  };
}

const U = (id: string, theme: number, extra: Partial<ReflectionUnitRef> = {}): ReflectionUnitRef => ({
  id,
  theme,
  hidden: false,
  review_q: [`${id}-q1`, `${id}-q2`],
  variants: [{ id: `${id}-a` }, { id: `${id}-b` }, { id: `${id}-h`, holdout: true }],
  ...extra,
});
const UNITS: ReflectionUnitRef[] = [
  U("u0", 0),
  U("sample", 0, { hidden: true }),
  U("1-1", 1, { axis: "wordorder", protocol: "modbus" }),
  U("1-2", 1, { axis: "point-address", protocol: "opcua" }),
  U("2-1", 2, { axis: "missed-change", protocol: "modbus" }),
  U("2-2", 2, { axis: "missed-change", protocol: "bacnet" }),
];
const NEXT_UNITS = UNITS.map((u) => ({ ...u, required: true }));

/** Tokyo wall clock: day `d` of November 2026 at hh:mm. */
const tokyo = (d: number, hh = 9, mm = 0) =>
  `2026-11-${String(d).padStart(2, "0")}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00+09:00`;
const at = (d: number, hh = 9, mm = 0) => new Date(tokyo(d, hh, mm));

const learned = (id: string, d: number, hh = 9) => [
  ev("unit_started", id, tokyo(d, hh)),
  ev("check_answer", id, tokyo(d, hh, 3), { correct: true }),
  ev("unit_completed", id, tokyo(d, hh, 5)),
];

describe("ふりかえり日", () => {
  it("is not due before any learning unit is completed (U0 does not count)", () => {
    const evs = [ev("unit_started", "u0", tokyo(1)), ev("unit_completed", "u0", tokyo(1))];
    expect(reflectionDue(evs, UNITS, at(20))).toBe(false);
  });

  it("comes 7 local days after the first completed unit", () => {
    const evs = learned("1-1", 1);
    expect(reflectionDue(evs, UNITS, at(1 + REFLECTION_EVERY_DAYS - 1, 23, 59))).toBe(false);
    expect(reflectionDue(evs, UNITS, at(1 + REFLECTION_EVERY_DAYS, 0, 1))).toBe(true);
  });

  it("counts days in the event's time zone, not UTC", () => {
    // 2026-11-01 08:00 in Tokyo is still 2026-10-31 in UTC.
    const evs = learned("1-1", 1, 8);
    // 2026-11-08 00:30 Tokyo = 2026-11-07 15:30 UTC: already the 8th locally.
    expect(reflectionDue(evs, UNITS, at(8, 0, 30))).toBe(true);
    expect(reflectionDue(evs, UNITS, at(7, 23, 30))).toBe(false);
  });

  it("a ふりかえり done (or put off) starts the next week from that day", () => {
    const evs = [...learned("1-1", 1), ev("reflection_done", null, tokyo(9))];
    expect(reflectionDue(evs, UNITS, at(9, 20))).toBe(false);
    expect(reflectionDue(evs, UNITS, at(15))).toBe(false);
    expect(reflectionDue(evs, UNITS, at(16))).toBe(true);
    const skipped = [...learned("1-1", 1), ev("reflection_skipped", null, tokyo(8))];
    expect(reflectionDue(skipped, UNITS, at(10))).toBe(false);
    expect(reflectionDue(skipped, UNITS, at(15))).toBe(true);
  });
});

describe("おかえり", () => {
  it("nextStep welcomes back after 3+ local days, and one new event ends it", () => {
    const evs = learned("1-1", 1, 22);
    expect(nextStep(evs, NEXT_UNITS, at(3, 23)).kind).not.toBe("welcome_back");
    // 2026-11-04 00:10 Tokyo: 3 local days later although less than 72 hours have passed.
    expect(nextStep(evs, NEXT_UNITS, at(4, 0, 10)).kind).toBe("welcome_back");
    const closed = [...evs, ev("welcome_closed", null, tokyo(4, 0, 11))];
    expect(nextStep(closed, NEXT_UNITS, at(4, 0, 12)).kind).not.toBe("welcome_back");
  });

  it("warm-up: a concept answered right before, in a completed unit of another protocol", () => {
    const evs = [...learned("1-1", 1), ...learned("2-1", 2), ...learned("2-2", 3)];
    const w = warmupItem(evs, UNITS);
    // 2-1 (modbus) has a scene in another protocol (2-2, bacnet), so it goes first.
    expect(w?.unit_id).toBe("2-1");
    expect(w?.item_unit).toBe("2-2");
    expect(w?.protocol).toBe("bacnet");
    expect(w?.holdout).toBe(false);
    expect(w?.due).toBe(false);
  });

  it("warm-up: without another protocol, another learning version of the same unit (never holdout)", () => {
    const evs = learned("1-1", 1);
    const seen = new Set<string | null>();
    let log = evs;
    for (let i = 0; i < 4; i++) {
      const w = warmupItem(log, UNITS);
      expect(w?.item_unit).toBe("1-1");
      expect(w?.variant_id).not.toBe("1-1-h");
      seen.add(w?.variant_id ?? null);
      log = [...log, ev("warmup_answer", "1-1", tokyo(5, 9, i), { correct: true })];
    }
    expect(seen.size).toBe(2); // it rotates between the learning versions
  });

  it("warm-up: null before any correct answer; a wrong answer is not a concept to warm up", () => {
    expect(warmupItem([], UNITS)).toBeNull();
    const evs = [
      ev("unit_started", "1-1", tokyo(1)),
      ev("check_answer", "1-1", tokyo(1), { correct: false }),
      ev("check_answer", "1-1", tokyo(1), { correct: "true" }),
    ];
    expect(warmupItem(evs, UNITS)).toBeNull();
  });

  it("warm-up answers never move the review schedule", () => {
    const evs = learned("1-1", 1);
    const before = mixedReview(evs, UNITS, at(2));
    const after = mixedReview(
      [...evs, ev("warmup_answer", "1-1", tokyo(2), { correct: true })],
      UNITS,
      at(2),
    );
    expect(after).toEqual(before);
  });
});

describe("混ぜた復習", () => {
  it("two questions on different axes, due ones first", () => {
    const evs = [...learned("1-1", 1), ...learned("1-2", 1, 10), ...learned("2-1", 6)];
    const items = mixedReview(evs, UNITS, at(8));
    expect(items).toHaveLength(2);
    expect(new Set(items.map((i) => i.axis)).size).toBe(2);
    expect(items[0]?.due).toBe(true);
  });

  it("fills with practice questions when nothing is due", () => {
    const evs = [...learned("1-1", 8), ...learned("2-1", 8, 10)];
    const items = mixedReview(evs, UNITS, at(8, 20));
    expect(items.map((i) => i.due)).toEqual([false, false]);
    expect(new Set(items.map((i) => i.unit_id))).toEqual(new Set(["1-1", "2-1"]));
  });

  it("keeps the day's limit of review answers", () => {
    const evs = [
      ...learned("1-1", 1),
      ...learned("1-2", 1, 10),
      ...Array.from({ length: REVIEWS_PER_DAY }, (_, i) =>
        ev("review_answer", i ? "1-2" : "1-1", tokyo(8, 8, i), { correct: true }),
      ),
    ];
    expect(mixedReview(evs, UNITS, at(8))).toEqual([]);
  });
});

describe("次のテーマの予想", () => {
  const made = (d: number, theme = 2) =>
    ev("forecast_made", null, tokyo(d, 21), { theme, q: `f${theme}`, choice: 1, sure: true });

  it("its answer is shown from the next local day, until it is read", () => {
    const evs = [made(8)];
    expect(forecastToReveal(evs, at(8, 23, 59))).toBeNull();
    expect(forecastMadeToday(evs, at(8, 23, 59))).toBe(true);
    expect(forecastToReveal(evs, at(9, 0, 1))).toEqual({ theme: 2, q: "f2", choice: 1, sure: true });
    const seen = [...evs, ev("forecast_seen", null, tokyo(9, 7), { theme: 2 })];
    expect(forecastToReveal(seen, at(9, 8))).toBeNull();
  });

  it("ignores malformed payloads", () => {
    const bad = [
      ev("forecast_made", null, tokyo(1), { theme: "2", q: "f2", choice: 0 }),
      ev("forecast_made", null, tokyo(1), { theme: 2, q: "", choice: 0 }),
      ev("forecast_made", null, tokyo(1), { theme: 2, q: "f2", choice: -1 }),
    ];
    expect(forecastToReveal(bad, at(5))).toBeNull();
  });

  it("the next theme is one past the highest theme with a completed unit", () => {
    expect(nextTheme([], UNITS)).toBe(2);
    expect(nextTheme(learned("1-1", 1), UNITS)).toBe(2);
    expect(nextTheme([...learned("1-1", 1), ...learned("2-1", 2)], UNITS)).toBe(3);
  });
});
