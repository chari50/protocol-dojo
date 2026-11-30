import type { Unit } from "../../content";
import type { LearnerEvent } from "../../core/log";
import { getUnitView } from "../unit/registry";
import { parseBlock } from "../unit/views/drill/content";

/**
 * 「さっきの問い」: the 問い of an unfinished unit as the learner saw it, in one line.
 * The unit's view fills in its placeholders (UnitView.question); without one, the
 * first paragraph of 問い is used when it has no placeholders. Null when neither works.
 */
export function unitQuestion(unit: Unit, events: readonly LearnerEvent[]): string | null {
  try {
    const q = getUnitView(unit.sim)?.question?.(unit, events);
    if (q && !/\{\w+\}/.test(q)) return q;
  } catch {
    // fall back to the text
  }
  const first = parseBlock(unit.sections.問い ?? "").paras[0];
  return first && !/\{\w+\}/.test(first) ? first : null;
}
