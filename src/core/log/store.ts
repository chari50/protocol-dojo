import { type LearnerEvent, type NewEvent, SCHEMA_V } from "./types";

/** The subset of the Web Storage API the store needs (lets tests pass a Map-backed fake). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LogStore {
  append(event: NewEvent): LearnerEvent;
  /** All events, in a stable order: device_ts, then device_id, then seq. */
  all(): readonly LearnerEvent[];
  /** Union by event_id. Returns the ids that were new, so an import can be undone. */
  merge(events: readonly LearnerEvent[]): { added: string[] };
  /** Remove events by id (only used to undo an import). */
  remove(ids: readonly string[]): void;
  subscribe(listener: () => void): () => void;
  readonly deviceId: string;
}

export interface StoreOptions {
  storage?: KeyValueStorage | null;
  now?: () => Date;
  timeZone?: () => string;
  randomId?: () => string;
}

const LOG_KEY = "pd.log.v1";
const DEVICE_KEY = "pd.device.v1";

function defaultRandomId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function defaultStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** ISO 8601 with the local offset, e.g. 2026-11-30T13:05:00.000+09:00 */
export function isoWithOffset(d: Date): string {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const pad = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, "0");
  const local = new Date(d.getTime() + off * 60_000).toISOString().slice(0, 23);
  return `${local}${sign}${pad(off / 60)}:${pad(off % 60)}`;
}

function compare(a: LearnerEvent, b: LearnerEvent): number {
  const ta = Date.parse(a.device_ts);
  const tb = Date.parse(b.device_ts);
  if (ta !== tb) return ta - tb;
  if (a.device_id !== b.device_id) return a.device_id < b.device_id ? -1 : 1;
  return a.seq - b.seq;
}

export function isLearnerEvent(v: unknown): v is LearnerEvent {
  if (typeof v !== "object" || v === null) return false;
  const e = v as Record<string, unknown>;
  return (
    e.schema_v === SCHEMA_V &&
    typeof e.event_id === "string" &&
    typeof e.device_id === "string" &&
    typeof e.seq === "number" &&
    typeof e.type === "string" &&
    typeof e.device_ts === "string" &&
    typeof e.tz === "string" &&
    typeof e.payload === "object" &&
    e.payload !== null
  );
}

export function createLogStore(opts: StoreOptions = {}): LogStore {
  const storage = opts.storage === undefined ? defaultStorage() : opts.storage;
  const now = opts.now ?? (() => new Date());
  const timeZone = opts.timeZone ?? (() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const randomId = opts.randomId ?? defaultRandomId;
  const listeners = new Set<() => void>();

  const read = (key: string): string | null => {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const write = (key: string, value: string): void => {
    try {
      storage?.setItem(key, value);
    } catch {
      // Storage full or blocked: keep working in memory for this session.
    }
  };

  let deviceId = read(DEVICE_KEY);
  if (!deviceId) {
    deviceId = randomId();
    write(DEVICE_KEY, deviceId);
  }

  let events: LearnerEvent[] = [];
  try {
    const parsed: unknown = JSON.parse(read(LOG_KEY) ?? "[]");
    if (Array.isArray(parsed)) events = parsed.filter(isLearnerEvent).sort(compare);
  } catch {
    events = [];
  }
  const ids = new Set(events.map((e) => e.event_id));
  let seq = events.reduce((m, e) => (e.device_id === deviceId ? Math.max(m, e.seq) : m), 0);
  let persistAsked = false;

  const save = () => {
    write(LOG_KEY, JSON.stringify(events));
    if (!persistAsked) {
      persistAsked = true;
      try {
        void navigator?.storage?.persist?.();
      } catch {
        // not available (tests, old browsers)
      }
    }
    for (const l of listeners) l();
  };

  const id = deviceId;
  return {
    deviceId: id,
    append(e) {
      seq += 1;
      const full: LearnerEvent = {
        schema_v: SCHEMA_V,
        event_id: randomId(),
        device_id: id,
        seq,
        unit_id: e.unit_id ?? null,
        item_id: e.item_id ?? null,
        variant_id: e.variant_id ?? null,
        content_ver: e.content_ver ?? null,
        type: e.type,
        payload: e.payload ?? {},
        device_ts: isoWithOffset(now()),
        tz: timeZone(),
      };
      events.push(full);
      ids.add(full.event_id);
      events.sort(compare);
      save();
      return full;
    },
    all() {
      return events;
    },
    merge(incoming) {
      const added: string[] = [];
      for (const e of incoming) {
        if (!isLearnerEvent(e) || ids.has(e.event_id)) continue;
        events.push(e);
        ids.add(e.event_id);
        added.push(e.event_id);
      }
      if (added.length) {
        events.sort(compare);
        save();
      }
      return { added };
    },
    remove(toRemove) {
      const drop = new Set(toRemove);
      const before = events.length;
      events = events.filter((e) => !drop.has(e.event_id));
      for (const d of drop) ids.delete(d);
      if (events.length !== before) save();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
