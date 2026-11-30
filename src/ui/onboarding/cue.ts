import type { LearnerEvent } from "../../core/log";
import type { IconName } from "../parts/Icon";

/**
 * きっかけ（次はいつ・何のあとに開くか）. Chosen once after the first unit of the course
 * (the first required unit in course order, see firstCourseUnit) and stored as a
 * `trigger_set` event { cue, label }, so a later screen (おかえり) can show it and
 * offer to choose again. 「あとで決める」 is stored as `trigger_skipped`.
 */
export const CUES = [
  { id: "commute", label: "通勤電車で", icon: "train" },
  { id: "lunch", label: "昼休みに", icon: "lunch_dining" },
  { id: "coffee", label: "コーヒーを淹れたら", icon: "coffee" },
  { id: "bedtime", label: "寝る前", icon: "bedtime" },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];

export type CueId = (typeof CUES)[number]["id"] | "custom";

/** A typed cue is cut to this many characters. */
export const MAX_CUE_CHARS = 40;

export interface Cue {
  id: CueId;
  label: string;
}

/** The trigger_set payload for a preset cue or a typed one. Returns null for an empty typed cue. */
export function cuePayload(id: CueId, typed = ""): { cue: CueId; label: string } | null {
  if (id === "custom") {
    const label = [...typed.trim()].slice(0, MAX_CUE_CHARS).join("");
    return label ? { cue: "custom", label } : null;
  }
  const preset = CUES.find((c) => c.id === id);
  return preset ? { cue: preset.id, label: preset.label } : null;
}

/**
 * The cue chosen last, or null. Payloads can come from imports or other tabs, so
 * they are read defensively: a known id wins, then a non-empty label, then a
 * non-empty free-text `cue` (older or hand-made events).
 */
export function latestCue(events: readonly LearnerEvent[]): Cue | null {
  let found: Cue | null = null;
  for (const e of events) {
    if (e.type !== "trigger_set") continue;
    const cue = e.payload.cue;
    const label = e.payload.label;
    const preset = typeof cue === "string" ? CUES.find((c) => c.id === cue) : undefined;
    if (preset) found = { id: preset.id, label: preset.label };
    else if (typeof label === "string" && label.trim()) found = { id: "custom", label: label.trim() };
    else if (typeof cue === "string" && cue.trim() && cue !== "custom")
      found = { id: "custom", label: cue.trim() };
  }
  return found;
}

/**
 * True once, after `afterUnit` (the first unit of the course) is completed: until a cue
 * is chosen or 「あとで決める」 is pressed. Never true while there is no such unit.
 */
export function shouldOfferCue(events: readonly LearnerEvent[], afterUnit: string | undefined): boolean {
  if (!afterUnit) return false;
  let done = false;
  for (const e of events) {
    if (e.type === "trigger_set" || e.type === "trigger_skipped") return false;
    if (e.type === "unit_completed" && e.unit_id === afterUnit) done = true;
  }
  return done;
}
