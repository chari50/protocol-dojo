import { describe, expect, it } from "vitest";
import { decodeEvents, decodeFile, encodeEvents, encodeFile, ImportError } from "./import";
import { createLogStore, type KeyValueStorage } from "./index";

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

function makeStore(storage = memoryStorage(), start = Date.UTC(2026, 10, 30, 3, 0, 0)) {
  let t = start;
  let n = 0;
  const tag = Math.random().toString(36).slice(2, 8);
  return createLogStore({
    storage,
    now: () => {
      t += 1000;
      return new Date(t);
    },
    timeZone: () => "Asia/Tokyo",
    randomId: () => `id-${tag}-${++n}`,
  });
}

function sampleLog(count = 5) {
  const s = makeStore();
  s.append({ type: "unit_started", unit_id: "1-1" });
  for (let i = 0; i < count - 2; i++)
    s.append({ type: "step_entered", unit_id: "1-1", payload: { step: (i % 4) + 1 } });
  s.append({ type: "term_added", unit_id: "1-1", payload: { term_id: "T4-WORDORDER-01", mode: "typed" } });
  return s.all();
}

const b64 = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function expectImportError(p: Promise<unknown>, code?: string) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(ImportError);
  expect((err as ImportError).message).toMatch(/[ぁ-ん]/);
  if (code) expect((err as ImportError).code).toBe(code);
}

describe("encodeEvents / decodeEvents", () => {
  it("round-trips with compression", async () => {
    const events = sampleLog(30);
    const payload = await encodeEvents(events);
    expect(payload.startsWith("1z.")).toBe(true);
    expect(payload).toMatch(/^[\w.-]+$/);
    expect(await decodeEvents(payload)).toEqual(events);
  });

  it("round-trips without compression (fallback)", async () => {
    const events = sampleLog(3);
    const payload = await encodeEvents(events, { compress: false });
    expect(payload.startsWith("1j.")).toBe(true);
    expect(await decodeEvents(payload)).toEqual(events);
  });

  it("compression makes the link shorter", async () => {
    const events = sampleLog(30);
    const z = await encodeEvents(events);
    const j = await encodeEvents(events, { compress: false });
    expect(z.length).toBeLessThan(j.length / 2);
  });

  it("keeps non-ASCII payload text intact", async () => {
    const s = makeStore();
    s.append({ type: "trigger_set", payload: { cue: "朝のコーヒーのあと" } });
    expect(await decodeEvents(await encodeEvents(s.all()))).toEqual(s.all());
  });

  it("accepts a whole link, not just the payload", async () => {
    const events = sampleLog(3);
    const link = `https://example.test/protocol-dojo/#import=${await encodeEvents(events)}`;
    expect(await decodeEvents(link)).toEqual(events);
  });

  it("throws a typed error for corrupted input", async () => {
    const good = await encodeEvents(sampleLog(10));
    await expectImportError(decodeEvents(""), "empty");
    await expectImportError(decodeEvents("xxx"), "encoding");
    await expectImportError(decodeEvents("9z.abcd"), "version");
    await expectImportError(decodeEvents("1z.$$$$"), "encoding");
    await expectImportError(decodeEvents(good.slice(0, Math.floor(good.length / 2))));
    await expectImportError(decodeEvents(`1z.${"A".repeat(40)}`));
    await expectImportError(decodeEvents(`1j.${b64("not json")}`), "json");
    await expectImportError(decodeEvents(`1j.${b64(JSON.stringify({ a: 1 }))}`), "json");
    await expectImportError(decodeEvents(`1j.${b64(JSON.stringify([{ nope: true }]))}`), "events");
  });
});

describe("importing into a store", () => {
  it("importing the same events twice leaves the count unchanged", async () => {
    const events = await decodeEvents(await encodeEvents(sampleLog(6)));
    const target = makeStore();
    expect(target.merge(events).added).toHaveLength(6);
    expect(target.merge(await decodeEvents(await encodeEvents(events))).added).toHaveLength(0);
    expect(target.all()).toHaveLength(6);
  });

  it("does not depend on the order of the events or of the imports", async () => {
    const a = sampleLog(4);
    const b = sampleLog(3);
    const x = makeStore();
    const y = makeStore();
    x.merge(await decodeEvents(await encodeEvents(a)));
    x.merge(await decodeEvents(await encodeEvents(b)));
    y.merge(await decodeEvents(await encodeEvents([...b].reverse())));
    y.merge(await decodeEvents(await encodeEvents([...a].reverse())));
    expect(x.all().map((e) => e.event_id)).toEqual(y.all().map((e) => e.event_id));
  });

  it("undo, then importing the same link again, survives a reload", async () => {
    const storage = memoryStorage();
    const events = await decodeEvents(await encodeEvents(sampleLog(3)));
    const s = makeStore(storage);
    s.remove(s.merge(events).added);
    expect(s.all()).toHaveLength(0);
    expect(s.merge(events).added).toHaveLength(3);
    expect(makeStore(storage).all()).toHaveLength(3);
  });
});

describe("file fallback", () => {
  it("round-trips through the .json file", async () => {
    const events = sampleLog(4);
    expect(await decodeFile(encodeFile(events))).toEqual(events);
  });

  it("also accepts a file that holds a link", async () => {
    const events = sampleLog(2);
    expect(await decodeFile(`#import=${await encodeEvents(events)}\n`)).toEqual(events);
  });

  it("rejects other files", async () => {
    await expectImportError(decodeFile(""), "empty");
    await expectImportError(decodeFile("{"), "json");
    await expectImportError(decodeFile(JSON.stringify({ app: "other", events: [] })), "json");
    await expectImportError(
      decodeFile(JSON.stringify({ app: "protocol-dojo", format: 2, events: [] })),
      "version",
    );
    await expectImportError(
      decodeFile(JSON.stringify({ app: "protocol-dojo", format: 1, events: [1] })),
      "events",
    );
  });
});
