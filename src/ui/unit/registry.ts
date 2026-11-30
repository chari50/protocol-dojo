import type { ComponentType } from "preact";
import type { Unit } from "../../content";
import type { LearnerEvent, NewEvent } from "../../core/log";
import type { Step } from "../../core/progress/unit-step";

/**
 * What a unit's sim view receives. A unit's frontmatter `sim:` names the view;
 * each ticket that adds a kind of unit registers its view here and never edits
 * the frame itself.
 */
export interface UnitViewProps {
  unit: Unit;
  step: Step;
  /** Record a learner event for this unit (unit_id is filled in). */
  emit: (e: Omit<NewEvent, "unit_id">) => void;
  /** Enable or disable 「次へ」, with an optional one-line hint shown next to it. */
  setAdvance: (canAdvance: boolean, hint?: string) => void;
}

export interface UnitView {
  /** Fixed top area: the equipment illustration and controller. */
  Stage: ComponentType<UnitViewProps>;
  /** The drawer content for steps 1 to 4 (予想・触る・確認・用語と完了). */
  Step: ComponentType<UnitViewProps>;
  /**
   * The unit's 問い as the learner saw it in the current attempt ({placeholders}
   * filled in). The おかえり screen and the home show it as 「さっきの問い」. Optional.
   */
  question?: (unit: Unit, events: readonly LearnerEvent[]) => string | null;
  /**
   * Values for the {placeholders} of the unit's text in the current attempt. With no
   * events, the first version's values (`npm run sheet` uses them). Optional.
   */
  vars?: (unit: Unit, events: readonly LearnerEvent[]) => Record<string, string>;
  /**
   * The 触る screen as text: the words, controls and replies the learner reads there.
   * `npm run sheet` adds it to the 触る section. Optional.
   */
  sheetTouch?: (unit: Unit, events: readonly LearnerEvent[]) => string;
}

const views = new Map<string, UnitView>();

export function registerUnitView(sim: string, view: UnitView): void {
  if (views.has(sim)) throw new Error(`unit view "${sim}" is already registered`);
  views.set(sim, view);
}

export function getUnitView(sim: string): UnitView | undefined {
  return views.get(sim);
}
