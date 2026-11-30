import type { VNode } from "preact";
import type { LearnerEvent } from "../../core/log";
import { isInProgress } from "../../core/progress/unit-step";
import { useEvents } from "../shell/log-context";
import { INTRO_UNIT, IntroScreen } from "./IntroScreen";

/** First visit: nothing logged yet, or only an unfinished U0. */
export function isFirstVisit(events: readonly LearnerEvent[]): boolean {
  if (events.length === 0) return true;
  return isInProgress(events, INTRO_UNIT) && events.every((e) => e.unit_id === INTRO_UNIT);
}

/** `#/`: U0 on the first visit, otherwise the home (`children`). */
export function StartScreen({ children }: { children: VNode }) {
  const events = useEvents();
  return isFirstVisit(events) ? <IntroScreen /> : children;
}
