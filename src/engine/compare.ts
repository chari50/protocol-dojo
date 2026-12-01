/**
 * Unit 2-4 「3つの読み方を並べる」: when the line to a device is cut, does the gateway find
 * out while it is cut? It does only when it talks to the device itself during the cut:
 *
 * - polling (2-1): the gateway reads every `interval` seconds from `first`; a read during
 *   the cut gets no answer.
 * - COV (2-2): the gateway subscribed at 0 and subscribes again every `renew` seconds
 *   (before the lifetime runs out); between those, only the device sends. A silent line
 *   looks the same as a value that does not change.
 * - Trap (2-3): only the device sends; the gateway waits on its port and never asks.
 *
 * Pure: times are seconds from the start of the scene.
 */

export const READ_WAYS = ["poll", "cov", "trap"] as const;
export type ReadWay = (typeof READ_WAYS)[number];

export interface CutScene {
  way: ReadWay;
  /** poll: seconds between reads, and the time of the first read (default 0). */
  interval?: number;
  first?: number;
  /** cov: seconds between subscribing again (the first subscription is at 0). */
  renew?: number;
  /** When the line is cut, and for how long (seconds). */
  cutAt: number;
  cutS: number;
}

function positive(name: string, v: number | undefined): number {
  if (v === undefined || !Number.isFinite(v) || v <= 0) throw new RangeError(`${name}: ${v}`);
  return v;
}

/** The first time at or after `t` that the gateway itself sends to the device, or null (Trap). */
export function nextAsk(scene: Omit<CutScene, "cutAt" | "cutS">, t: number): number | null {
  if (!Number.isFinite(t) || t < 0) throw new RangeError(`t: ${t}`);
  if (scene.way === "trap") return null;
  if (scene.way === "poll") {
    const every = positive("interval", scene.interval);
    const first = scene.first ?? 0;
    if (!Number.isFinite(first) || first < 0) throw new RangeError(`first: ${first}`);
    if (t <= first) return first;
    return first + Math.ceil((t - first) / every) * every;
  }
  const every = positive("renew", scene.renew);
  return Math.ceil(t / every) * every;
}

/** Seconds from the cut to the gateway's next own request (null: it never asks). */
export function secondsToNextAsk(scene: CutScene): number | null {
  positive("cutS", scene.cutS);
  const at = nextAsk(scene, scene.cutAt);
  return at === null ? null : at - scene.cutAt;
}

/** Whether the gateway finds out while the line is cut: its own request falls inside the cut. */
export function noticesCut(scene: CutScene): boolean {
  const s = secondsToNextAsk(scene);
  return s !== null && s < scene.cutS;
}
