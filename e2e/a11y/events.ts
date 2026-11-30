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
    content_ver: e.unit_id ? 1 : null,
    type: e.type,
    payload: e.payload ?? {},
    device_ts: new Date(Date.UTC(2026, 10, 30, 3, 0, i)).toISOString().replace("Z", "+00:00"),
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

/** Two glossary terms learned (1-1's term and one more). */
export const someTerms = () =>
  makeEvents([
    { type: "term_added", unit_id: "1-1", payload: { term_id: "T4-WORDORDER-01", mode: "chip" } },
    { type: "term_added", unit_id: "1-1", payload: { term_id: "T2-COV-01", mode: "chip" } },
  ]);
