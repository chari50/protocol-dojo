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

/** Old 1-1 (now 1-4) learned and old 1-2 (now 1-5) started, as stored before the move. */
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
  it("old 1-1 progress shows as 1-4 progress", () => {
    const { store } = storeWith(legacyLog());
    const evs = store.all();
    expect(completedIds(evs)).toEqual(new Set(["1-4"]));
    expect(evs.filter((e) => e.unit_id === "1-1")).toEqual([]);
    // the home resumes old 1-2 as 1-5, and the preview points at 1-5 too
    const s = nextStep(evs, units, new Date("2026-11-30T12:00:00+09:00"));
    expect(s.kind === "resume" && s.unit.id).toBe("1-5");
    expect(previewedUnitId(evs)).toBe("1-5");
    // its review schedule moves with it (review_q ids keep their old names)
    expect(schedules(evs, units).has("1-4")).toBe(true);
    expect(schedules(evs, units).has("1-1")).toBe(false);
  });

  it("maps all four old ids, and old 1-4 to 1-7 (not 1-4)", () => {
    const evs = ["1-1", "1-2", "1-3", "1-4"].map((u) => readLegacy(old("unit_completed", u)));
    expect(evs.map((e) => e.unit_id)).toEqual(["1-4", "1-5", "1-6", "1-7"]);
    const { store } = storeWith(["1-1", "1-2", "1-3", "1-4"].map((u) => old("unit_completed", u)));
    expect(completedIds(store.all())).toEqual(new Set(["1-4", "1-5", "1-6", "1-7"]));
    // every moved unit exists under its new id
    for (const id of ["1-4", "1-5", "1-6", "1-7"]) expect(units.some((u) => u.id === id)).toBe(true);
  });

  it("does not remap a new-style 1-1 event (content_ver 2)", () => {
    const e = old("unit_completed", "1-1", { next_preview_unit: "1-2" }, 2);
    expect(readLegacy(e)).toBe(e);
    const { store } = storeWith([e]);
    expect(store.all()[0]?.unit_id).toBe("1-1");
    expect(store.all()[0]?.payload.next_preview_unit).toBe("1-2");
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

  it("stamps new theme-1 events so they are never read as old ones", () => {
    const { store } = storeWith([]);
    // a view may leave content_ver out (step_entered, term_added): it is still the new 1-4
    const a = store.append({ type: "step_entered", unit_id: "1-4", payload: { step: 2 } });
    const b = store.append({ type: "unit_completed", unit_id: "1-1", content_ver: 1 });
    const c = store.append({ type: "unit_started", unit_id: "2-1", content_ver: 1 });
    expect([a.content_ver, b.content_ver, c.content_ver]).toEqual([2, 2, 1]);
    expect(store.all().map((e) => e.unit_id)).toEqual(["1-4", "1-1", "2-1"]);
  });

  it("applies to imported logs (#import links) the same way", async () => {
    const payload = await encodeEvents(legacyLog(), { compress: false });
    const { store } = storeWith([]);
    store.merge(await decodeEvents(`https://example.test/#import=${payload}`));
    expect(completedIds(store.all())).toEqual(new Set(["1-4"]));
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
