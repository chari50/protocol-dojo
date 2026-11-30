import type { LearnerEvent } from "../../src/core/log";

/** Build learner events exactly as src/core/log/types.ts defines them (for seeding localStorage). */
export function makeEvents(
  list: { type: LearnerEvent["type"]; unit_id?: string | null; payload?: Record<string, unknown> }[],
  device = "a11y-device",
): LearnerEvent[] {
  return list.map((e, i) => ({
    schema_v: 1,
    event_id: `${device}-${i + 1}`,
    device_id: device,
    seq: i + 1,
    unit_id: e.unit_id ?? null,
    item_id: null,
    variant_id: null,
    // 2: theme-1 ids are in the current numbering (older events are read as 1-1 → 1-4 and so on)
    content_ver: e.unit_id ? 2 : null,
    type: e.type,
    payload: e.payload ?? {},
    // Just now, one second apart: the home treats a long gap differently (おかえり).
    device_ts: new Date(Date.now() - (list.length - i) * 1000).toISOString().replace("Z", "+00:00"),
    tz: "Asia/Tokyo",
  }));
}

/** A unit opened at `step` (1-4), with nothing else done. */
export const atStep = (unitId: string, step: number) =>
  makeEvents([
    { type: "unit_started", unit_id: unitId },
    ...Array.from({ length: step }, (_, i) => ({
      type: "step_entered" as const,
      unit_id: unitId,
      payload: { step: i + 1 },
    })),
  ]);

/** Two glossary terms learned (the word-order term and one more). */
export const someTerms = () =>
  makeEvents([
    { type: "term_added", unit_id: "1-4", payload: { term_id: "T4-WORDORDER-01", mode: "chip" } },
    { type: "term_added", unit_id: "2-2", payload: { term_id: "T2-COV-01", mode: "chip" } },
  ]);

/** U0 done: the home shows instead of U0. */
export const U0_DONE = [
  { type: "unit_started" as const, unit_id: "u0" },
  { type: "unit_completed" as const, unit_id: "u0" },
];

/** U0 and the first unit of the course just completed: the home offers the きっかけ dialog. */
export const afterFirst = (firstUnitId: string) =>
  makeEvents([
    ...U0_DONE,
    { type: "unit_started", unit_id: firstUnitId },
    { type: "unit_completed", unit_id: firstUnitId },
  ]);

/** iPhone Safari (not from the home screen): the dialog adds the 「ホーム画面に追加」 guide. */
export const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
