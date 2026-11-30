import { describe, expect, it } from "vitest";
import { units } from "../../content/load";
import { completedIds, nextStep, previewedUnitId } from "../progress/next-step";
import { schedules } from "../progress/review";
import { decodeEvents, encodeEvents } from "./import";
import { createLogStore, type KeyValueStorage, type LearnerEvent, readLegacy, SCHEMA_V } from "./index";

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

let n = 0;
/** An event as an older version of the app stored it (content_ver 1 or missing). */
const old = (
  type: LearnerEvent["type"],
  unit_id: string | null,
  payload: Record<string, unknown> = {},
  content_ver: number | null = 1,
): LearnerEvent => ({
  schema_v: SCHEMA_V,
  event_id: `old-${++n}`,
  device_id: "old-device",
  seq: n,
  unit_id,
  item_id: null,
  variant_id: null,
  content_ver,
  type,
  payload,
  device_ts: new Date(Date.UTC(2026, 10, 29, 3, 0, n)).toISOString(),
  tz: "Asia/Tokyo",
});

/** v0: old 1-1 (now 4-4) learned and old 1-2 (now 1-7) started, as stored before both moves. */
const legacyLog = (): LearnerEvent[] => [
  old("unit_started", "1-1"),
  old("check_answer", "1-1", { answer: "1", correct: true, fixed: true }),
  old("term_added", "1-1", { term_id: "T4-WORDORDER-01", mode: "chip" }, null),
  old("sim_action", "1-1", { action: "next_preview", next_preview_unit: "1-2" }),
  old("unit_completed", "1-1", { next_preview_unit: "1-2" }),
  old("unit_started", "1-2"),
  old("step_entered", "1-2", { step: 2 }, null),
];

function storeWith(events: LearnerEvent[]) {
  const storage = memoryStorage();
  storage.setItem("pd.log.v1", JSON.stringify(events));
  const store = createLogStore({ storage, timeZone: () => "Asia/Tokyo" });
  return { store, storage };
}

describe("reading logs from before the theme-1 renumbering", () => {
  it("old 1-1 progress shows as 4-4 progress (two hops: 1-1 → 1-4 → 4-4)", () => {
    const { store } = storeWith(legacyLog());
    const evs = store.all();
    expect(completedIds(evs)).toEqual(new Set(["4-4"]));
    expect(evs.filter((e) => e.unit_id === "1-1" || e.unit_id === "1-4")).toEqual([]);
    // the home resumes old 1-2 as 1-7, and the preview points at 1-7 too
    const s = nextStep(evs, units, new Date("2026-11-30T12:00:00+09:00"));
    expect(s.kind === "resume" && s.unit.id).toBe("1-7");
    expect(previewedUnitId(evs)).toBe("1-7");
    // its review schedule moves with it (review_q ids keep their old names)
    expect(schedules(evs, units).has("4-4")).toBe(true);
    expect(schedules(evs, units).has("1-1")).toBe(false);
  });

  it("maps all four v0 ids through both steps", () => {
    const evs = ["1-1", "1-2", "1-3", "1-4"].map((u) => readLegacy(old("unit_completed", u)));
    expect(evs.map((e) => e.unit_id)).toEqual(["4-4", "1-7", "1-8", "1-9"]);
    // a missing content_ver is a v0 event too
    expect(readLegacy(old("unit_completed", "1-1", {}, null)).unit_id).toBe("4-4");
    const { store } = storeWith(["1-1", "1-2", "1-3", "1-4"].map((u) => old("unit_completed", u)));
    expect(completedIds(store.all())).toEqual(new Set(["4-4", "1-7", "1-8", "1-9"]));
    // every moved unit exists under its new id
    for (const id of ["4-4", "1-7", "1-8", "1-9"]) expect(units.some((u) => u.id === id)).toBe(true);
  });

  it("maps content_ver 2 ids with the second table only (one hop)", () => {
    const evs = ["1-4", "1-5", "1-6", "1-7"].map((u) =>
      readLegacy(old("unit_completed", u, { next_preview_unit: u }, 2)),
    );
    expect(evs.map((e) => e.unit_id)).toEqual(["4-4", "1-7", "1-8", "1-9"]);
    expect(evs.map((e) => e.payload.next_preview_unit)).toEqual(["4-4", "1-7", "1-8", "1-9"]);
    // content_ver 2 ids outside the table stay as they are
    const t2 = old("unit_completed", "2-1", { next_preview_unit: "2-2" }, 2);
    expect(readLegacy(t2)).toBe(t2);
    // a v0 review of old 1-1 asked from another unit's item moves too
    const r = readLegacy(old("review_answer", "1-2", { correct: true, item_unit: "1-1" }));
    expect([r.unit_id, r.payload.item_unit]).toEqual(["1-7", "4-4"]);
  });

  it("does not remap a current event (content_ver 3)", () => {
    const e = old("unit_completed", "1-4", { next_preview_unit: "1-5" }, 3);
    expect(readLegacy(e)).toBe(e);
    const { store } = storeWith([e]);
    expect(store.all()[0]?.unit_id).toBe("1-4");
    expect(store.all()[0]?.payload.next_preview_unit).toBe("1-5");
  });

  it("never rewrites stored events", () => {
    const log = legacyLog();
    const { store, storage } = storeWith(log);
    const before = storage.data.get("pd.log.v1");
    store.all();
    expect(storage.data.get("pd.log.v1")).toBe(before);
    expect(store.raw().map((e) => e.unit_id)).toEqual(log.map((e) => e.unit_id));
    // appending keeps the old events as they were
    store.append({ type: "quick_done" });
    const stored = JSON.parse(storage.data.get("pd.log.v1") ?? "[]") as LearnerEvent[];
    expect(stored.filter((e) => e.device_id === "old-device")).toEqual(log);
  });

  it("stamps new theme-1 and theme-4 events so they are never read as old ones", () => {
    const { store } = storeWith([]);
    // a view may leave content_ver out (step_entered, term_added): it is still the new 1-4
    const a = store.append({ type: "step_entered", unit_id: "1-4", payload: { step: 2 } });
    const b = store.append({ type: "unit_completed", unit_id: "1-1", content_ver: 1 });
    const c = store.append({ type: "unit_started", unit_id: "2-1", content_ver: 1 });
    const d = store.append({ type: "unit_completed", unit_id: "4-4", content_ver: 2 });
    const e = store.append({ type: "sim_action", unit_id: "2-3", payload: { next_preview_unit: "1-7" } });
    const f = store.append({ type: "unit_started", unit_id: "1-9", content_ver: 5 });
    expect([a, b, c, d, e, f].map((x) => x.content_ver)).toEqual([3, 3, 1, 3, 3, 5]);
    expect(store.all().map((x) => x.unit_id)).toEqual(["1-4", "1-1", "2-1", "4-4", "2-3", "1-9"]);
  });

  it("applies to imported logs (#import links) the same way", async () => {
    const payload = await encodeEvents(legacyLog(), { compress: false });
    const { store } = storeWith([]);
    store.merge(await decodeEvents(`https://example.test/#import=${payload}`));
    expect(completedIds(store.all())).toEqual(new Set(["4-4"]));
    // and sending it on keeps the stored form, so the next device maps it once too
    expect(store.raw().map((e) => e.unit_id)).toContain("1-1");
  });

  it("returns the same array until the log changes", () => {
    const { store } = storeWith(legacyLog());
    const a = store.all();
    expect(store.all()).toBe(a);
    store.append({ type: "quick_done" });
    expect(store.all()).not.toBe(a);
  });
});
