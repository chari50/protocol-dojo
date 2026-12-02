/**
 * Unit 2-7: a notification with an answer (SNMP InformRequest, RFC 3416 §4.2.7) next to one
 * without (SNMPv2-Trap, §4.2.6).
 *
 * - The receiver answers each one it gets with a Response (§4.2.7). The sender waits `timeoutS`
 *   for it and, when none comes, sends the same notification again, at most `retries` times;
 *   after the last wait it gives up (RFC 3413 §3.3 (6)). The defaults of SNMP-TARGET-MIB are
 *   snmpTargetAddrTimeout 1500 (TimeInterval, 0.01 s: 15 s) and snmpTargetAddrRetryCount 3
 *   (RFC 3413 §4.1.2, RFC 2579 TimeInterval).
 * - A Trap is sent once and nobody answers it (§4.2.6).
 * - Times are seconds; a send at t reaches the receiver unless it is lost on the way or the
 *   receiver is stopped at t (down is [from, to): back at `to`).
 */

export type NoticeForm = "trap" | "inform";

export interface InformSetting {
  /** Seconds the sender waits for the Response before sending again. */
  timeoutS: number;
  /** Sends after the first one, at most. */
  retries: number;
}

/** SNMP-TARGET-MIB DEFVALs: 1500 hundredths of a second and 3 retries (RFC 3413 §4.1.2). */
export const INFORM_DEFAULT: InformSetting = { timeoutS: 15, retries: 3 };

export interface NoticeScene {
  /** The receiver is stopped from `from` until `to` (seconds, `to` not included). */
  down?: readonly [number, number];
  /** 0-based sends lost on the way to the receiver. */
  lostSends?: readonly number[];
  /** 0-based sends whose Response is lost on the way back. */
  lostReplies?: readonly number[];
}

export interface NoticeAttempt {
  /** Seconds the send left the sender. */
  t: number;
  /** The receiver got it. */
  reached: boolean;
  /** Its Response got back to the sender (always false for a Trap). */
  answered: boolean;
}

export interface Delivery {
  attempts: NoticeAttempt[];
  /** How many times the receiver got the notification (2 when only a Response was lost). */
  received: number;
  /** The sender got a Response. */
  acked: boolean;
  /** When the sender stops waiting without a Response (inform only), else null. */
  gaveUpAt: number | null;
}

function check(s: InformSetting): void {
  if (!(s.timeoutS > 0) || !Number.isInteger(s.retries) || s.retries < 0)
    throw new RangeError("timeoutS は正の数、retries は 0 以上の整数です");
}

/** The most sends of one notification: the first and every retry. */
export function maxSends(s: InformSetting): number {
  check(s);
  return s.retries + 1;
}

/** When the sender gives up on a notification first sent at `firstAt` that is never answered. */
export function giveUpAt(firstAt: number, s: InformSetting): number {
  return firstAt + maxSends(s) * s.timeoutS;
}

/** When the last send of a notification first sent at `firstAt` goes out, if none is answered. */
export function lastSendAt(firstAt: number, s: InformSetting): number {
  return firstAt + (maxSends(s) - 1) * s.timeoutS;
}

const isDown = (t: number, down?: readonly [number, number]) =>
  down !== undefined && t >= down[0] && t < down[1];

/** What happens to one notification sent at `firstAt`. */
export function deliver(
  form: NoticeForm,
  firstAt: number,
  s: InformSetting,
  scene: NoticeScene = {},
): Delivery {
  const most = form === "trap" ? 1 : maxSends(s);
  const attempts: NoticeAttempt[] = [];
  for (let i = 0; i < most; i++) {
    const t = firstAt + i * s.timeoutS;
    const reached = !(scene.lostSends ?? []).includes(i) && !isDown(t, scene.down);
    const answered = form === "inform" && reached && !(scene.lostReplies ?? []).includes(i);
    attempts.push({ t, reached, answered });
    if (answered) break;
  }
  const acked = attempts.some((a) => a.answered);
  return {
    attempts,
    received: attempts.filter((a) => a.reached).length,
    acked,
    gaveUpAt: form === "inform" && !acked ? giveUpAt(firstAt, s) : null,
  };
}

/** Sends of a notification with an answer until it is answered or given up (the 予想 of 2-7). */
export function sendsUntilAnswered(firstAt: number, s: InformSetting, scene: NoticeScene): number {
  return deliver("inform", firstAt, s, scene).attempts.length;
}
