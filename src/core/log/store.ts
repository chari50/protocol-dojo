import { readLegacy, stampContentVer } from "./legacy";
import { type LearnerEvent, type NewEvent, SCHEMA_V } from "./types";

/** The subset of the Web Storage API the store needs (lets tests pass a Map-backed fake). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LogStore {
  append(event: NewEvent): LearnerEvent;
  /**
   * All events, in a stable order: device_ts, then device_id, then seq, as the app
   * reads them now (events from before the theme-1 renumbering carry the new unit ids;
   * see ./legacy.ts). The same array is returned until the log changes.
   */
  all(): readonly LearnerEvent[];
  /** All events exactly as stored (for sending the log to another device). */
  raw(): readonly LearnerEvent[];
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
const REMOVED_KEY = "pd.removed.v1";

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

  // Another tab may write to the same storage at any time, so every write first
  // re-reads what is stored and keeps the union by event_id (never a blind overwrite).
  // Ids removed by "undo import" are remembered so a stale tab cannot bring them back.
  const readJsonArray = (key: string): unknown[] => {
    try {
      const parsed: unknown = JSON.parse(read(key) ?? "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };
  const removed = new Set(readJsonArray(REMOVED_KEY).filter((v): v is string => typeof v === "string"));
  let events: LearnerEvent[] = readJsonArray(LOG_KEY)
    .filter(isLearnerEvent)
    .filter((e) => !removed.has(e.event_id))
    .sort(compare);
  const ids = new Set(events.map((e) => e.event_id));
  const ownMaxSeq = () => events.reduce((m, e) => (e.device_id === deviceId ? Math.max(m, e.seq) : m), 0);
  let seq = ownMaxSeq();
  let persistAsked = false;
  // What all() hands out: `events` read through readLegacy, rebuilt after any change.
  let view: readonly LearnerEvent[] | null = null;

  /** Pull in whatever other tabs stored. Returns true if anything changed. */
  const reconcile = (): boolean => {
    let changed = false;
    for (const r of readJsonArray(REMOVED_KEY)) {
      if (typeof r === "string" && !removed.has(r)) {
        removed.add(r);
        if (ids.delete(r)) changed = true;
      }
    }
    if (changed) events = events.filter((e) => ids.has(e.event_id));
    for (const e of readJsonArray(LOG_KEY)) {
      if (!isLearnerEvent(e) || ids.has(e.event_id) || removed.has(e.event_id)) continue;
      events.push(e);
      ids.add(e.event_id);
      changed = true;
    }
    if (changed) {
      events.sort(compare);
      seq = Math.max(seq, ownMaxSeq());
      view = null;
    }
    return changed;
  };

  const notify = () => {
    for (const l of listeners) l();
  };

  const save = () => {
    reconcile();
    view = null;
    write(LOG_KEY, JSON.stringify(events));
    if (removed.size) write(REMOVED_KEY, JSON.stringify([...removed]));
    if (!persistAsked) {
      persistAsked = true;
      try {
        void navigator?.storage?.persist?.();
      } catch {
        // not available (tests, old browsers)
      }
    }
    notify();
  };

  try {
    addEventListener?.("storage", (ev: StorageEvent) => {
      if ((ev.key === LOG_KEY || ev.key === REMOVED_KEY) && reconcile()) notify();
    });
  } catch {
    // no window (tests)
  }

  const id = deviceId;
  return {
    deviceId: id,
    append(e) {
      reconcile();
      seq += 1;
      const full: LearnerEvent = {
        schema_v: SCHEMA_V,
        event_id: randomId(),
        device_id: id,
        seq,
        unit_id: e.unit_id ?? null,
        item_id: e.item_id ?? null,
        variant_id: e.variant_id ?? null,
        content_ver: stampContentVer(e),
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
      view ??= events.map(readLegacy);
      return view;
    },
    raw() {
      return events;
    },
    merge(incoming) {
      const added: string[] = [];
      let unremoved = false;
      for (const e of incoming) {
        if (!isLearnerEvent(e) || ids.has(e.event_id)) continue;
        // Importing again after an undo: the person asked for these events, so forget the undo.
        // Written before save() so its reconcile() does not read the old list back.
        if (removed.delete(e.event_id)) unremoved = true;
        events.push(e);
        ids.add(e.event_id);
        added.push(e.event_id);
      }
      if (unremoved) write(REMOVED_KEY, JSON.stringify([...removed]));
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
      for (const d of drop) {
        ids.delete(d);
        removed.add(d);
      }
      if (events.length !== before) save();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
