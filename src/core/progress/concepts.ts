import { checkChoiceIndex, choiceConcepts, probeConcepts } from "../../content/concepts";
import type { Unit } from "../../content/schema";
import type { LearnerEvent } from "../log";

/**
 * 「見直すとよい言葉」 (curriculum D-3), for the 教える人のための機能 (the printable sheet
 * and the mark on 「使う言葉」). Computed from the log every time; nothing is stored.
 *
 * Only the evidence the app records today is used:
 * - a wrong 確認 answer: the chosen item's `choice_concepts` (strong −);
 * - a review answered right, sure and without a hint (not the おかえり warm-up): the
 *   unit's 確認 `probes` (strong +).
 * The latest of these decides. A word looked up (primer_seen, term_peeked), a 「たぶん」
 * or hinted right answer and a completed unit never change it (D-3: 調べる人が損をしない,
 * a guess is not proof). A 確認 answer is read only with the unit's current content_ver,
 * because choices are numbers into that version's list.
 */
export type WordState = "review" | "ok";

type StateUnit = Pick<Unit, "id" | "content_ver" | "sections" | "choice_concepts" | "probes">;

export function wordStates(
  events: readonly LearnerEvent[],
  units: readonly StateUnit[],
): Map<string, WordState> {
  const byId = new Map(units.map((u) => [u.id, u]));
  const out = new Map<string, WordState>();
  for (const e of events) {
    if (e.type === "check_answer" && e.payload.correct === false && e.unit_id) {
      const u = byId.get(e.unit_id);
      if (!u || e.content_ver !== u.content_ver) continue;
      const i = checkChoiceIndex(u, e.payload);
      if (i === null) continue;
      for (const c of choiceConcepts(u, "check", i)) out.set(c, "review");
    } else if (e.type === "review_answer") {
      const p = e.payload;
      if (p.correct !== true || p.sure !== true || p.hinted === true) continue;
      const from = typeof p.item_unit === "string" ? p.item_unit : e.unit_id;
      const u = from ? byId.get(from) : undefined;
      if (!u) continue;
      for (const c of probeConcepts(u, "check")) out.set(c, "ok");
    }
  }
  return out;
}

/** The concepts to look at again, in the order they were last missed (most recent first). */
export function reviewWords(events: readonly LearnerEvent[], units: readonly StateUnit[]): string[] {
  const states = wordStates(events, units);
  const order: string[] = [];
  for (const [id, s] of states) if (s === "review") order.push(id);
  // Map keeps first-insertion order; rebuild by the latest wrong answer instead.
  const last = new Map<string, number>();
  const byId = new Map(units.map((u) => [u.id, u]));
  events.forEach((e, n) => {
    if (e.type !== "check_answer" || e.payload.correct !== false || !e.unit_id) return;
    const u = byId.get(e.unit_id);
    if (!u || e.content_ver !== u.content_ver) return;
    const i = checkChoiceIndex(u, e.payload);
    if (i !== null) for (const c of choiceConcepts(u, "check", i)) last.set(c, n);
  });
  return order.sort((a, b) => (last.get(b) ?? 0) - (last.get(a) ?? 0));
}
