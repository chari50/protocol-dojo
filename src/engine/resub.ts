/**
 * Unit 2-8: a COV subscription that a restart of the controller wipes out.
 *
 * Minutes from 9:00. The gateway subscribes at 0 and again every `renewMin` minutes. A
 * subscription made at s lasts until s + lifetimeMin (not included), unless the controller
 * restarts at R with s ≤ R: the scene's controller keeps no subscription across a restart (a
 * device choice, read in its datasheet; ASHRAE 135 is not read here, so the claim is kind: field).
 * Right after each subscribe the controller sends one notification of the present value. A
 * change (bigger than COV_Increment) at t is notified when a subscription is live at t.
 */

export interface ResubInput {
  /** Minutes between subscribes (the first is at 0). */
  renewMin: number;
  /** How long one subscription lasts, minutes (3600 s = 60). */
  lifetimeMin: number;
  /** Minute the controller restarts, or null. Never on a subscribe minute. */
  restartAt: number | null;
  /** Minutes the value changes by more than COV_Increment. */
  changes: readonly number[];
  /** End of the timeline, minutes (not included). */
  endMin: number;
}

export interface ResubRun {
  subscribes: number[];
  /** Changes notified, and changes that were not. */
  notified: number[];
  missed: number[];
  /** No subscription live from `from` until `to` (the next subscribe), or null. */
  silence: { from: number; to: number } | null;
}

function checkRenew(renewMin: number): void {
  if (!(renewMin > 0)) throw new RangeError("renewMin は正の数です");
}

/** The subscribe minutes from 0 up to (not including) endMin. */
export function subscribeTimes(renewMin: number, endMin: number): number[] {
  checkRenew(renewMin);
  const out: number[] = [];
  for (let t = 0; t < endMin; t += renewMin) out.push(t);
  return out;
}

/** The first subscribe strictly after t. */
export function nextSubscribeAfter(t: number, renewMin: number): number {
  checkRenew(renewMin);
  return (Math.floor(t / renewMin) + 1) * renewMin;
}

/** Whether a subscription is live at t. */
export function liveAt(t: number, input: Omit<ResubInput, "changes" | "endMin">): boolean {
  checkRenew(input.renewMin);
  const s = Math.floor(t / input.renewMin) * input.renewMin;
  if (input.restartAt !== null && s <= input.restartAt && input.restartAt <= t) return false;
  return t < s + input.lifetimeMin;
}

/** Minutes without a subscription after a restart at R: until the next subscribe. */
export function silenceAfterRestart(renewMin: number, restartAt: number): number {
  return nextSubscribeAfter(restartAt, renewMin) - restartAt;
}

export function resubRun(input: ResubInput): ResubRun {
  if (input.restartAt !== null && input.restartAt % input.renewMin === 0)
    throw new RangeError("restartAt は購読し直す時刻と重ねません");
  const subs = subscribeTimes(input.renewMin, input.endMin);
  for (const t of input.changes)
    if (subs.includes(t) || t === input.restartAt)
      throw new RangeError("変化の時刻は、購読し直す時刻・再起動の時刻と重ねません（L-269）");
  const notified: number[] = [];
  const missed: number[] = [];
  for (const t of input.changes) (liveAt(t, input) ? notified : missed).push(t);
  const silence =
    input.restartAt === null
      ? null
      : { from: input.restartAt, to: nextSubscribeAfter(input.restartAt, input.renewMin) };
  return { subscribes: subs, notified, missed, silence };
}

/** "9:35" for 35, "10:05" for 65. */
export function clock9(min: number): string {
  const h = 9 + Math.floor(min / 60);
  return `${h}:${String(min % 60).padStart(2, "0")}`;
}

/** Minutes without a subscription in each renewal when renewMin is longer than the lifetime. */
export function expiryGap(renewMin: number, lifetimeMin: number): number {
  checkRenew(renewMin);
  return Math.max(0, renewMin - lifetimeMin);
}

/** The longest wait after a restart: one just after a subscribe waits almost a whole renewMin. */
export function worstSilence(renewMin: number): number {
  checkRenew(renewMin);
  return renewMin;
}
