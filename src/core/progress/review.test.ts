import { describe, expect, it } from "vitest";
import { type LearnerEvent, SCHEMA_V } from "../log";
import {
  canRecordReview,
  dueReviews,
  extraPending,
  INTERVALS,
  localDay,
  mastery,
  quickReview,
  REVIEWS_PER_DAY,
  type ReviewItem,
  type ReviewUnitRef,
  schedules,
} from "./review";

const TZ = "Asia/Tokyo";
const DAY0 = "2026-11-01";

/** 09:00 local on DAY0 + `d`, plus `min` minutes. */
function at(d: number, min = 0): string {
  const t = new Date(`${DAY0}T09:00:00+09:00`);
  t.setTime(t.getTime() + d * 86_400_000 + min * 60_000);
  // Write it with the +09:00 offset, as the store does.
  const local = new Date(t.getTime() + 9 * 3_600_000).toISOString().slice(0, 19);
  return `${local}+09:00`;
}
const nowAt = (d: number, min = 600) => new Date(at(d, min));

let n = 0;
function ev(
  type: LearnerEvent["type"],
  unit_id: string | null,
  ts: string,
  payload: Record<string, unknown> = {},
  extra: Partial<LearnerEvent> = {},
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
    tz: TZ,
    ...extra,
  };
}

const unit = (id: string, extra: Partial<ReviewUnitRef> = {}): ReviewUnitRef => ({
  id,
  hidden: false,
  review_q: [`${id}-q1`, `${id}-q2`],
  variants: [{ id: `${id}-a` }, { id: `${id}-b` }, { id: `${id}-c` }, { id: `${id}-h`, holdout: true }],
  ...extra,
});

const U11 = unit("1-1", { axis: "wordorder", protocol: "modbus" });
const POLL = unit("2-1", { axis: "missed", protocol: "modbus" });
const COV = unit("2-2", { axis: "missed", protocol: "bacnet" });
const TRAP = unit("2-3", { axis: "missed", protocol: "snmp" });
const UNITS = [U11, POLL, COV, TRAP];

const learn = (id: string, d: number, min = 0): LearnerEvent[] => [
  ev("unit_started", id, at(d, min)),
  ev("check_answer", id, at(d, min + 2), { correct: true, fixed: true }),
  ev("unit_completed", id, at(d, min + 4)),
];
const answer = (
  item: ReviewItem,
  d: number,
  correct: boolean,
  more: Record<string, unknown> = {},
  min = 30,
) =>
  ev(
    "review_answer",
    item.unit_id,
    at(d, min),
    {
      correct,
      sure: false,
      hinted: false,
      item_unit: item.item_unit,
      axis: item.axis,
      protocol: item.protocol,
      ...more,
    },
    { item_id: item.q, variant_id: item.variant_id },
  );

const dueDay = (events: LearnerEvent[], id: string) => {
  const s = schedules(events, UNITS).get(id);
  return s?.due_day === null || s === undefined ? s?.due_day : s.due_day - localDay(nowAt(0), TZ);
};

describe("review schedule", () => {
  it("is due one day after the unit, then 3, 7 and 21 days after each correct answer", () => {
    const evs = learn("1-1", 0);
    expect(dueReviews(evs, UNITS, nowAt(0))).toEqual([]);
    expect(dueDay(evs, "1-1")).toBe(1);
    let day = 0;
    for (const gap of INTERVALS) {
      day += gap;
      expect(dueReviews(evs, UNITS, nowAt(day - 1))).toEqual([]);
      const [item] = dueReviews(evs, UNITS, nowAt(day));
      expect(item?.unit_id).toBe("1-1");
      evs.push(answer(item as ReviewItem, day, true));
    }
    expect(schedules(evs, UNITS).get("1-1")).toMatchObject({ stage: 4, due_day: null });
    expect(dueReviews(evs, UNITS, nowAt(day + 100))).toEqual([]);
  });

  it("goes back to the next day after a wrong answer (sure or not), then 3 days again", () => {
    const evs = learn("1-1", 0);
    const r1 = dueReviews(evs, UNITS, nowAt(1))[0] as ReviewItem;
    evs.push(answer(r1, 1, true)); // → due day 4
    const r2 = dueReviews(evs, UNITS, nowAt(4))[0] as ReviewItem;
    evs.push(answer(r2, 4, false, { sure: true })); // sure and wrong → next day
    expect(dueDay(evs, "1-1")).toBe(5);
    expect(schedules(evs, UNITS).get("1-1")?.stage).toBe(0);
    const r3 = dueReviews(evs, UNITS, nowAt(5))[0] as ReviewItem;
    evs.push(answer(r3, 5, false)); // wrong again → next day
    expect(dueDay(evs, "1-1")).toBe(6);
    const r4 = dueReviews(evs, UNITS, nowAt(6))[0] as ReviewItem;
    evs.push(answer(r4, 6, true));
    expect(dueDay(evs, "1-1")).toBe(9);
  });

  it("does not move the schedule for a correct answer given before the due day", () => {
    const evs = learn("1-1", 0);
    const early = quickReview(evs, UNITS, nowAt(0)) as ReviewItem;
    expect(early.due).toBe(false);
    evs.push(answer(early, 0, true, {}, 60));
    expect(dueDay(evs, "1-1")).toBe(1);
  });

  it("reads payloads defensively (a string 'true' is not a correct answer)", () => {
    const evs = learn("1-1", 0);
    const r = dueReviews(evs, UNITS, nowAt(1))[0] as ReviewItem;
    evs.push(answer(r, 1, true, { correct: "true" }));
    expect(dueDay(evs, "1-1")).toBe(2);
  });

  it("offers at most 2 a day, oldest due first, and never the same unit twice a day", () => {
    const evs = [...learn("2-1", 0), ...learn("2-2", 1), ...learn("2-3", 2)];
    const due = dueReviews(evs, UNITS, nowAt(3));
    expect(due.map((i) => i.unit_id)).toEqual(["2-1", "2-2"]);
    evs.push(answer(due[0] as ReviewItem, 3, false));
    // 2-1 answered (wrong) today: only one slot left, and 2-1 is not offered again today.
    expect(dueReviews(evs, UNITS, nowAt(3)).map((i) => i.unit_id)).toEqual(["2-2"]);
    evs.push(answer(dueReviews(evs, UNITS, nowAt(3))[0] as ReviewItem, 3, true));
    expect(dueReviews(evs, UNITS, nowAt(3))).toEqual([]);
    expect(quickReview(evs, UNITS, nowAt(3))).toBeNull();
  });

  it("uses a learning version first, then the holdout or another protocol from the 7-day review", () => {
    const evs = [...learn("2-2", 0), ...learn("2-1", 0, 20)];
    const first = dueReviews(evs, UNITS, nowAt(1)).find((i) => i.unit_id === "2-1") as ReviewItem;
    expect(first).toMatchObject({ item_unit: "2-1", holdout: false });
    expect(first.variant_id).not.toBe("2-1-a"); // the unit itself showed version a
    // Walk 2-1 to its 7-day review (stage 2).
    evs.push(answer(first, 1, true));
    const second = dueReviews(evs, UNITS, nowAt(4)).find((i) => i.unit_id === "2-1") as ReviewItem;
    evs.push(answer(second, 4, true));
    const third = dueReviews(evs, UNITS, nowAt(11)).find((i) => i.unit_id === "2-1") as ReviewItem;
    // Same axis, other protocol, already learned → the COV question is mixed in.
    expect(third).toMatchObject({ item_unit: "2-2", protocol: "bacnet", axis: "missed", holdout: true });
    expect(third.q.startsWith("2-2-")).toBe(true);
    // A unit with no other protocol on its axis gets its holdout instead.
    const solo = [...learn("1-1", 0)];
    for (const d of [1, 4]) solo.push(answer(dueReviews(solo, UNITS, nowAt(d))[0] as ReviewItem, d, true));
    expect(dueReviews(solo, UNITS, nowAt(11))[0]).toMatchObject({
      item_unit: "1-1",
      variant_id: "1-1-h",
      holdout: true,
    });
  });

  it("ignores hidden units and units the learner has not completed", () => {
    const hidden = unit("sample", { hidden: true });
    const evs = [...learn("sample", 0), ev("unit_started", "1-1", at(0, 10))];
    expect(dueReviews(evs, [...UNITS, hidden], nowAt(5))).toEqual([]);
    expect(quickReview(evs, [...UNITS, hidden], nowAt(5))).toBeNull();
  });
});

describe("recording a review answer from a stale screen", () => {
  it("refuses a second answer for the same unit on the same day (e.g. another tab)", () => {
    const base = [...learn("1-1", 0), ...learn("2-1", 0, 10)];
    const item = dueReviews(base, UNITS, nowAt(1))[0] as ReviewItem;
    expect(canRecordReview(base, item.unit_id, nowAt(1))).toBe(true);
    const after = [...base, answer(item, 1, true)];
    expect(canRecordReview(after, item.unit_id, nowAt(1))).toBe(false);
    expect(canRecordReview(after, "2-2", nowAt(1))).toBe(true);
  });

  it("refuses once the day's limit is used up", () => {
    const base = [...learn("1-1", 0), ...learn("2-1", 0, 10), ...learn("2-2", 0, 20)];
    const items = dueReviews(base, UNITS, nowAt(1));
    expect(items).toHaveLength(REVIEWS_PER_DAY);
    const after = [...base, ...items.map((it, k) => answer(it, 1, true, {}, 30 + k))];
    expect(canRecordReview(after, "2-2", nowAt(1))).toBe(false);
  });
});

describe("おまけ after a unit", () => {
  it("is pending only right after finishing a unit on a day a review is due", () => {
    const evs = learn("1-1", 0);
    expect(extraPending(evs, UNITS, nowAt(0))).toBe(false); // nothing due yet
    evs.push(...learn("2-1", 1));
    expect(extraPending(evs, UNITS, nowAt(1))).toBe(true);
    expect(extraPending(evs, UNITS, nowAt(2))).toBe(false); // not today any more
    evs.push(ev("review_skipped", null, at(1, 30)));
    expect(extraPending(evs, UNITS, nowAt(1))).toBe(false);
  });
});

describe("mastery", () => {
  it("is none, then ○ after touching the unit", () => {
    expect(mastery([], U11)).toBe("none");
    expect(mastery([ev("unit_started", "1-1", at(0))], U11)).toBe("touched");
  });

  it("◐ needs a correct answer on a later day without a hint", () => {
    const evs = learn("1-1", 0);
    const r = dueReviews(evs, UNITS, nowAt(1))[0] as ReviewItem;
    // The same day does not count.
    expect(mastery([...evs, answer(r, 0, true, {}, 60)], U11)).toBe("touched");
    // A correct answer with a hint does not count.
    expect(mastery([...evs, answer(r, 1, true, { hinted: true })], U11)).toBe("touched");
    // A wrong answer does not count.
    expect(mastery([...evs, answer(r, 1, false)], U11)).toBe("touched");
    expect(mastery([...evs, answer(r, 1, true)], U11)).toBe("recalled");
  });

  it("◐ also from doing the unit's 確認 again on a later day, unless a hint was used", () => {
    const evs = learn("1-1", 0);
    const again = [ev("unit_started", "1-1", at(2)), ev("check_answer", "1-1", at(2, 2), { correct: true })];
    expect(mastery([...evs, ...again], U11)).toBe("recalled");
    const hinted = [
      ev("unit_started", "1-1", at(2)),
      ev("check_answer", "1-1", at(2, 1), { correct: false }),
      ev("hint_used", "1-1", at(2, 1), { level: 1 }),
      ev("check_answer", "1-1", at(2, 2), { correct: true }),
    ];
    expect(mastery([...evs, ...hinted], U11)).toBe("touched");
    // A unit finished across two days is not a review yet.
    const split = [
      ev("unit_started", "2-1", at(0)),
      ev("check_answer", "2-1", at(1), { correct: true }),
      ev("unit_completed", "2-1", at(1, 1)),
    ];
    expect(mastery(split, POLL)).toBe("touched");
  });

  it("● needs a correct answer in another protocol of the same axis, 7 or more days later", () => {
    const evs = [...learn("2-1", 0), ...learn("2-2", 0, 20)];
    const covItem: ReviewItem = {
      unit_id: "2-1",
      item_unit: "2-2",
      q: "2-2-q1",
      variant_id: "2-2-h",
      axis: "missed",
      protocol: "bacnet",
      holdout: true,
      due: true,
      attempt: 2,
    };
    expect(mastery([...evs, answer(covItem, 6, true)], POLL)).toBe("recalled"); // too early for ●
    expect(mastery([...evs, answer(covItem, 7, true)], POLL)).toBe("transferred");
    expect(mastery([...evs, answer(covItem, 7, true, { hinted: true })], POLL)).toBe("touched");
    // The same protocol is not a transfer, nor is another axis.
    const sameProto = { ...covItem, item_unit: "2-1", protocol: "modbus" };
    expect(mastery([...evs, answer(sameProto, 8, true)], POLL)).toBe("recalled");
    const otherAxis = { ...covItem, axis: "wordorder" };
    expect(mastery([...evs, answer(otherAxis, 8, true)], POLL)).toBe("recalled");
    // An answer to the COV unit's own review in bacnet also shows transfer for polling.
    const own = { ...covItem, unit_id: "2-2" };
    expect(mastery([...evs, answer(own, 9, true)], POLL)).toBe("transferred");
  });
});

describe("40 days at one unit a day", () => {
  /** A seeded random so the run is the same every time. */
  function rng(seed: number) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 2 ** 32;
    };
  }

  it("never offers or records more than 2 reviews a day", () => {
    const protocols = ["modbus", "bacnet", "snmp", "opcua"];
    const units: ReviewUnitRef[] = Array.from({ length: 40 }, (_, i) =>
      unit(`u${i}`, { axis: `axis${Math.floor(i / 4)}`, protocol: protocols[i % 4] }),
    );
    for (const seed of [1, 7, 42]) {
      const rand = rng(seed);
      const evs: LearnerEvent[] = [];
      let total = 0;
      for (let d = 0; d < 40; d++) {
        const offered = new Set<string>();
        evs.push(...learn(`u${d}`, d));
        let min = 30;
        // おまけ after the unit: answer what is offered, skip sometimes.
        for (;;) {
          const due = dueReviews(evs, units, nowAt(d, min));
          for (const i of due) {
            expect(i.due).toBe(true);
            expect(schedules(evs, units).get(i.unit_id)?.due_day).toBeLessThanOrEqual(
              localDay(nowAt(d, min), TZ),
            );
          }
          const item = due[0];
          if (!item || rand() < 0.1) break;
          offered.add(item.unit_id);
          const r = rand();
          evs.push(answer(item, d, r > 0.25, { sure: r < 0.1 }, min));
          min += 1;
        }
        // Some evenings also use 30秒 mode.
        if (rand() < 0.5) {
          const q = quickReview(evs, units, nowAt(d, 600));
          if (q) evs.push(answer(q, d, rand() > 0.2, {}, 600));
          evs.push(ev("quick_done", null, at(d, 601)));
        }
        const today = localDay(nowAt(d), TZ);
        const answeredToday = evs.filter(
          (e) => e.type === "review_answer" && localDay(new Date(e.device_ts), TZ) === today,
        ).length;
        expect(answeredToday).toBeLessThanOrEqual(REVIEWS_PER_DAY);
        expect(offered.size).toBeLessThanOrEqual(REVIEWS_PER_DAY);
        total += answeredToday;
      }
      // Reviews really happen (the cap is not just keeping everything out).
      expect(total).toBeGreaterThan(40);
    }
  });
});
