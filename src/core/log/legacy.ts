import type { LearnerEvent, NewEvent } from "./types";

/**
 * Unit renumbering of theme 1 (v0.1 feedback): the four units that were 1-1..1-4 moved
 * to 1-4..1-7 with `content_ver: 2`, so that new units can come first.
 *
 * Stored events are never rewritten. Events written before the move (content_ver
 * missing or below RENUMBERED_AT) are read with the new numbers instead: the store
 * applies `readLegacy` to what it hands out, so imports (#import links and files)
 * are covered the same way. review_q, item ids and variant ids keep their old names.
 */
export const RENUMBERED_UNITS: Readonly<Record<string, string>> = {
  "1-1": "1-4",
  "1-2": "1-5",
  "1-3": "1-6",
  "1-4": "1-7",
};

/** The content_ver from which unit ids of theme 1 are in the new numbering. */
export const RENUMBERED_AT = 2;

/** Every id whose meaning depends on the numbering: the old ids and the new ones. */
const AMBIGUOUS = new Set<string>([...Object.keys(RENUMBERED_UNITS), ...Object.values(RENUMBERED_UNITS)]);

/** Payload fields that hold a unit id (see the payload notes in ./types.ts). */
const UNIT_FIELDS = ["next_preview_unit", "item_unit"] as const;

function isLegacy(e: Pick<LearnerEvent, "content_ver">): boolean {
  return e.content_ver === null || e.content_ver === undefined || e.content_ver < RENUMBERED_AT;
}

const renumber = (id: string): string => RENUMBERED_UNITS[id] ?? id;

/**
 * One event as the app reads it now. Returns the same object when nothing changes;
 * otherwise a copy with unit_id (and unit ids in the payload) in the new numbering.
 * Apply it once to a stored event, never to its result (new 1-4 would become 1-7).
 */
export function readLegacy(e: LearnerEvent): LearnerEvent {
  if (!isLegacy(e)) return e;
  let payload = e.payload;
  for (const k of UNIT_FIELDS) {
    const v = payload[k];
    if (typeof v === "string" && RENUMBERED_UNITS[v]) {
      if (payload === e.payload) payload = { ...e.payload };
      payload[k] = renumber(v);
    }
  }
  const unitId = e.unit_id !== null && RENUMBERED_UNITS[e.unit_id] ? renumber(e.unit_id) : e.unit_id;
  if (unitId === e.unit_id && payload === e.payload) return e;
  return { ...e, unit_id: unitId, payload };
}

/**
 * The content_ver to store with a new event. Any event this app writes about a theme-1
 * unit is in the new numbering, so its content_ver is at least RENUMBERED_AT even when
 * the caller left it out (otherwise a new 1-4 event would later be read as old 1-4).
 */
export function stampContentVer(e: NewEvent): number | null {
  const v = e.content_ver ?? null;
  const ids = [e.unit_id, ...UNIT_FIELDS.map((k) => e.payload?.[k])];
  const touchesTheme1 = ids.some((id) => typeof id === "string" && AMBIGUOUS.has(id));
  if (!touchesTheme1) return v;
  return v === null || v < RENUMBERED_AT ? RENUMBERED_AT : v;
}
