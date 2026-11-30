import { describe, expect, it } from "vitest";
import { createLogStore, type KeyValueStorage } from "./index";

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

function makeStore(storage = memoryStorage(), start = Date.UTC(2026, 10, 30, 3, 0, 0)) {
  let t = start;
  let n = 0;
  return createLogStore({
    storage,
    now: () => {
      t += 1000;
      return new Date(t);
    },
    timeZone: () => "Asia/Tokyo",
    randomId: () => `id-${++n}-${Math.random().toString(36).slice(2, 8)}`,
  });
}

describe("learner log store", () => {
  it("appends events with ids, sequence numbers and time zone", () => {
    const s = makeStore();
    const a = s.append({ type: "unit_started", unit_id: "1-1" });
    const b = s.append({ type: "step_entered", unit_id: "1-1", payload: { step: 2 } });
    expect(a.seq).toBe(1);
    expect(b.seq).toBe(2);
    expect(b.tz).toBe("Asia/Tokyo");
    expect(s.all().map((e) => e.type)).toEqual(["unit_started", "step_entered"]);
  });

  it("survives a reload from the same storage", () => {
    const storage = memoryStorage();
    const s1 = makeStore(storage);
    s1.append({ type: "unit_started", unit_id: "1-1" });
    const s2 = makeStore(storage);
    expect(s2.all()).toHaveLength(1);
    expect(s2.deviceId).toBe(s1.deviceId);
    expect(s2.append({ type: "unit_completed", unit_id: "1-1" }).seq).toBe(2);
  });

  it("merging the same events twice does not change the count", () => {
    const a = makeStore();
    a.append({ type: "unit_started", unit_id: "1-1" });
    a.append({ type: "term_added", unit_id: "1-1", payload: { term_id: "T4-WORDORDER-01", mode: "chip" } });
    const b = makeStore();
    expect(b.merge(a.all()).added).toHaveLength(2);
    expect(b.merge(a.all()).added).toHaveLength(0);
    expect(b.all()).toHaveLength(2);
  });

  it("merge order does not matter", () => {
    const a = makeStore(memoryStorage(), Date.UTC(2026, 10, 1));
    const b = makeStore(memoryStorage(), Date.UTC(2026, 10, 2));
    a.append({ type: "unit_started", unit_id: "1-1" });
    b.append({ type: "unit_started", unit_id: "1-2" });
    const x = makeStore();
    const y = makeStore();
    x.merge(a.all());
    x.merge(b.all());
    y.merge(b.all());
    y.merge(a.all());
    expect(x.all().map((e) => e.event_id)).toEqual(y.all().map((e) => e.event_id));
  });

  it("ignores malformed events and can undo an import", () => {
    const a = makeStore();
    a.append({ type: "unit_started", unit_id: "1-1" });
    const b = makeStore();
    const { added } = b.merge([...a.all(), { nope: true } as never]);
    expect(added).toHaveLength(1);
    b.remove(added);
    expect(b.all()).toHaveLength(0);
  });

  it("keeps working when storage throws", () => {
    const broken: KeyValueStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    const s = makeStore(broken as never);
    s.append({ type: "unit_started" });
    expect(s.all()).toHaveLength(1);
  });
});

describe("two tabs sharing one storage", () => {
  it("does not lose events written by the other tab", () => {
    const storage = memoryStorage();
    const tabA = makeStore(storage);
    const tabB = makeStore(storage);
    tabA.append({ type: "unit_started", unit_id: "1-1" });
    tabB.append({ type: "unit_started", unit_id: "1-2" });
    const reloaded = makeStore(storage);
    expect(
      reloaded
        .all()
        .map((e) => e.unit_id)
        .sort(),
    ).toEqual(["1-1", "1-2"]);
    expect(new Set(reloaded.all().map((e) => e.seq)).size).toBe(2);
  });

  it("an undone import stays undone even if a stale tab saves later", () => {
    const storage = memoryStorage();
    const other = makeStore();
    other.append({ type: "unit_started", unit_id: "1-1" });
    const tabA = makeStore(storage);
    const tabB = makeStore(storage);
    const { added } = tabA.merge(other.all());
    tabB.append({ type: "quick_done" }); // B now also holds the imported event
    tabA.remove(added);
    tabB.append({ type: "quick_done" }); // stale B saves again
    const reloaded = makeStore(storage);
    expect(reloaded.all().some((e) => added.includes(e.event_id))).toBe(false);
    expect(reloaded.all()).toHaveLength(2);
  });
});
