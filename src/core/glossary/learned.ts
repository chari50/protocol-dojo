import type { LearnerEvent } from "../log";
import type { GlossaryEntry } from "./schema";

/** Term ids the learner has added, unique, in the order they were first added. Computed from the log. */
export function learnedTermIds(events: readonly LearnerEvent[]): string[] {
  const seen = new Set<string>();
  for (const e of events) {
    if (e.type !== "term_added") continue;
    const id = e.payload.term_id;
    if (typeof id === "string" && id) seen.add(id);
  }
  return [...seen];
}

/** The learned terms that exist in the glossary, in the order they were first added. */
export function learnedEntries(
  events: readonly LearnerEvent[],
  find: (id: string) => GlossaryEntry | undefined,
): GlossaryEntry[] {
  return learnedTermIds(events)
    .map(find)
    .filter((e): e is GlossaryEntry => e !== undefined);
}

/** Themes that contain at least one learned term (the default export scope), ascending. */
export function learnedThemes(learned: readonly GlossaryEntry[]): number[] {
  return [...new Set(learned.map((e) => e.theme))].sort((a, b) => a - b);
}
