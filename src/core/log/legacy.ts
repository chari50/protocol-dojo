import type { LearnerEvent, NewEvent } from "./types";

/**
 * Unit renumbering of theme 1, in two published steps. Stored events are never
 * rewritten: the store applies `readLegacy` to what it hands out (imports included),
 * and every step newer than the event's content_ver applies, oldest first.
 *
 * Step 1 (v0.1 feedback, content_ver 2): the four units that were 1-1..1-4 moved to
 * 1-4..1-7 so that new units could come first.
 * Step 2 (v0.1 curriculum, content_ver 3): word order moved to theme 4 (1-4 → 4-4) and
 * the other three moved behind the new network units (1-5..1-7 → 1-7..1-9).
 *
 * So a v0 event for 1-1 reads as 4-4 (1-1 → 1-4 → 4-4), a content_ver 2 event for 1-4
 * reads as 4-4, and a content_ver 3 event is read as stored. review_q, item ids and
 * variant ids keep their old names.
 */
export const RENUMBERED_UNITS: Readonly<Record<string, string>> = {
  "1-1": "1-4",
  "1-2": "1-5",
  "1-3": "1-6",
  "1-4": "1-7",
};

/** The content_ver from which unit ids of theme 1 are in step 1's numbering. */
export const RENUMBERED_AT = 2;

/** Step 2: content_ver 2 ids → the ids used from content_ver 3 on. */
export const RENUMBERED_UNITS_2: Readonly<Record<string, string>> = {
  "1-4": "4-4",
  "1-5": "1-7",
  "1-6": "1-8",
  "1-7": "1-9",
};

/** The content_ver from which unit ids of themes 1 and 4 are in step 2's numbering. */
export const RENUMBERED_AT_2 = 3;

/** The steps, oldest first. */
const STEPS: readonly { at: number; table: Readonly<Record<string, string>> }[] = [
  { at: RENUMBERED_AT, table: RENUMBERED_UNITS },
  { at: RENUMBERED_AT_2, table: RENUMBERED_UNITS_2 },
];

/** The lowest content_ver a new event about a theme-1 or theme-4 unit is stored with. */
const CURRENT = RENUMBERED_AT_2;

/** Payload fields that hold a unit id (see the payload notes in ./types.ts). */
const UNIT_FIELDS = ["next_preview_unit", "item_unit", "to_unit"] as const;

/** unit_started.return_to: { unit_id, step } (段階2), a unit id one level down. */
const returnToId = (p: Record<string, unknown> | undefined): unknown => {
  const r = p?.return_to;
  return r && typeof r === "object" ? (r as Record<string, unknown>).unit_id : undefined;
};

/** Units of theme 1 and theme 4: the themes whose ids changed meaning in some step. */
const RENUMBERED_THEMES = /^[14]-\d$/;

const verOf = (e: Pick<LearnerEvent, "content_ver">): number =>
  typeof e.content_ver === "number" ? e.content_ver : 1;

/** One id read through every step newer than `ver`, oldest first. */
function renumber(id: string, ver: number): string {
  let out = id;
  for (const s of STEPS) if (ver < s.at) out = s.table[out] ?? out;
  return out;
}

/**
 * One event as the app reads it now. Returns the same object when nothing changes;
 * otherwise a copy with unit_id (and unit ids in the payload) in the current numbering.
 * Apply it once to a stored event, never to its result (a current 1-4 would become 4-4).
 */
export function readLegacy(e: LearnerEvent): LearnerEvent {
  const ver = verOf(e);
  if (ver >= CURRENT) return e;
  let payload = e.payload;
  for (const k of UNIT_FIELDS) {
    const v = payload[k];
    if (typeof v !== "string") continue;
    const to = renumber(v, ver);
    if (to !== v) {
      if (payload === e.payload) payload = { ...e.payload };
      payload[k] = to;
    }
  }
  const back = returnToId(payload);
  if (typeof back === "string") {
    const to = renumber(back, ver);
    if (to !== back) {
      if (payload === e.payload) payload = { ...e.payload };
      payload.return_to = { ...(payload.return_to as Record<string, unknown>), unit_id: to };
    }
  }
  const unitId = e.unit_id === null ? null : renumber(e.unit_id, ver);
  if (unitId === e.unit_id && payload === e.payload) return e;
  return { ...e, unit_id: unitId, payload };
}

/**
 * The content_ver to store with a new event. Any event this app writes about a theme-1
 * or theme-4 unit is in the current numbering, so its content_ver is at least
 * RENUMBERED_AT_2 even when the caller left it out (otherwise a new 1-7 event would
 * later be read as the content_ver 2 1-7, which is now 1-9).
 */
export function stampContentVer(e: NewEvent): number | null {
  const v = e.content_ver ?? null;
  const ids = [e.unit_id, ...UNIT_FIELDS.map((k) => e.payload?.[k]), returnToId(e.payload)];
  const touches = ids.some((id) => typeof id === "string" && RENUMBERED_THEMES.test(id));
  if (!touches) return v;
  return v === null || v < CURRENT ? CURRENT : v;
}
