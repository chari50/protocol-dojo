import type { LearnerEvent } from "../log";
import { completedIds, nextStep, stepUnit, themeComplete, type UnitRef } from "./next-step";

/** 済み / いま / これから. */
export type MapState = "done" | "now" | "later";

export interface ThemeRef {
  no: number;
  name: string;
}

export interface MapUnit<U extends UnitRef> {
  unit: U;
  state: MapState;
}

export interface MapTheme<U extends UnitRef> {
  no: number;
  name: string;
  state: MapState;
  /** Visible units of the theme, in recommended order. Empty: 準備中. */
  units: MapUnit<U>[];
}

/**
 * 「全体の地図」: every theme in order, each with its visible units and a state,
 * computed from the events each time (nothing is stored).
 *
 * - A unit is いま when it is the one the home suggests (nextStep), 済み when it
 *   has been completed, otherwise これから.
 * - A theme is いま when it holds the いま unit, 済み when all of its required
 *   units are completed (themeComplete), otherwise これから.
 */
export function courseMap<U extends UnitRef>(
  events: readonly LearnerEvent[],
  units: readonly U[],
  themes: readonly ThemeRef[],
  now: Date,
): MapTheme<U>[] {
  const current = stepUnit(nextStep(events, units, now));
  const done = completedIds(events);
  const stateOf = (u: U): MapState =>
    current && u.id === current.id ? "now" : done.has(u.id) ? "done" : "later";
  return themes.map((th) => {
    const list = units
      .filter((u) => !u.hidden && u.theme === th.no)
      .map((u) => ({ unit: u, state: stateOf(u) }));
    const state: MapState = list.some((m) => m.state === "now")
      ? "now"
      : themeComplete(events, units, th.no)
        ? "done"
        : "later";
    return { no: th.no, name: th.name, state, units: list };
  });
}

/** The first sentence of a text (up to and including the first 「。」). */
export function firstSentence(text: string): string {
  const i = text.indexOf("。");
  return i < 0 ? text : text.slice(0, i + 1);
}
