import { describe, expect, it } from "vitest";
import { THEMES } from "../../content/schema";
import { type LearnerEvent, type NewEvent, SCHEMA_V } from "../log";
import { courseMap, firstSentence, type MapState } from "./course-map";
import type { UnitRef } from "./next-step";

const U = (id: string, theme: number, extra: Partial<UnitRef> = {}): UnitRef => ({
  id,
  theme,
  required: true,
  hidden: false,
  ...extra,
});
// Recommended order, as content/load.ts sorts it. Ids are arbitrary on purpose.
const UNITS: UnitRef[] = [
  U("u0", 0, { hidden: true, required: false }),
  U("sample", 0, { hidden: true, required: false }),
  U("1-1", 1),
  U("1-2", 1),
  U("1-3", 1),
  U("2-1", 2),
  U("2-2", 2, { hidden: true }),
];

let n = 0;
function ev(e: NewEvent, ts: string): LearnerEvent {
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
    tz: "Asia/Tokyo",
  };
}
const NOW = new Date("2026-11-30T12:00:00+09:00");
const T = (h: number) => `2026-11-30T${String(h).padStart(2, "0")}:00:00.000+09:00`;
const started = (id: string, h: number) => ev({ type: "unit_started", unit_id: id }, T(h));
const completed = (id: string, h: number) => [
  started(id, h),
  ev({ type: "unit_completed", unit_id: id }, T(h)),
];

/** { theme no: theme state, unit id: unit state } for compact assertions. */
function states(events: LearnerEvent[]): Record<string, MapState> {
  const out: Record<string, MapState> = {};
  for (const th of courseMap(events, UNITS, THEMES, NOW)) {
    out[`T${th.no}`] = th.state;
    for (const m of th.units) out[m.unit.id] = m.state;
  }
  return out;
}

describe("courseMap", () => {
  it("lists all 8 themes in order, with visible units only, in recommended order", () => {
    const map = courseMap([], UNITS, THEMES, NOW);
    expect(map.map((t) => t.name)).toEqual([
      "全体像",
      "読み方",
      "発見",
      "型と単位",
      "品質と時刻",
      "送信",
      "活用",
      "安全",
    ]);
    expect(map[0]?.units.map((m) => m.unit.id)).toEqual(["1-1", "1-2", "1-3"]);
    expect(map[1]?.units.map((m) => m.unit.id)).toEqual(["2-1"]);
    for (const t of map.slice(2)) expect(t.units).toEqual([]);
  });

  it("with no log, the first unit is いま and everything else これから", () => {
    expect(states([])).toEqual({
      T1: "now",
      "1-1": "now",
      "1-2": "later",
      "1-3": "later",
      T2: "later",
      "2-1": "later",
      T3: "later",
      T4: "later",
      T5: "later",
      T6: "later",
      T7: "later",
      T8: "later",
    });
  });

  it("completed units are 済み and the next one in order is いま", () => {
    const s = states([...completed("1-1", 8), ...completed("1-2", 9)]);
    expect([s["1-1"], s["1-2"], s["1-3"], s.T1]).toEqual(["done", "done", "now", "now"]);
  });

  it("an in-progress unit is いま even when an earlier one is not done", () => {
    const s = states([...completed("1-1", 8), started("1-3", 9)]);
    expect([s["1-1"], s["1-2"], s["1-3"]]).toEqual(["done", "later", "now"]);
  });

  it("a theme is 済み once all its required units are, and いま moves to the next theme", () => {
    const s = states([...completed("1-1", 8), ...completed("1-2", 9), ...completed("1-3", 10)]);
    expect([s.T1, s.T2, s["2-1"]]).toEqual(["done", "now", "now"]);
  });

  it("when every unit is done, nothing is いま", () => {
    const all = ["1-1", "1-2", "1-3", "2-1"].flatMap((id, i) => completed(id, 8 + i));
    const s = states(all);
    expect(Object.values(s)).not.toContain("now");
    expect([s.T1, s.T2, s.T3]).toEqual(["done", "done", "later"]);
  });

  it("follows the content: renumbered or added units need no code change", () => {
    const renumbered = [U("1-1", 1), U("1-2", 1), U("1-3", 1), U("1-4", 1), U("1-5", 1)];
    const map = courseMap([...completed("1-1", 8)], renumbered, THEMES, NOW);
    expect(map[0]?.units.map((m) => `${m.unit.id}:${m.state}`)).toEqual([
      "1-1:done",
      "1-2:now",
      "1-3:later",
      "1-4:later",
      "1-5:later",
    ]);
  });
});

describe("firstSentence", () => {
  it("keeps the text up to the first 。", () => {
    expect(firstSentence("一文目です。二文目です。")).toBe("一文目です。");
    expect(firstSentence("句点なし")).toBe("句点なし");
  });
});
