/**
 * Calculations of units 2-7 (inform.ts) and 2-8 (resub.ts), registered in CALCS (calcs.ts)
 * so `computed:` and TEST_VECTORS are checked against the same functions the views use.
 */
import {
  deliver,
  giveUpAt,
  type InformSetting,
  lastSendAt,
  maxSends,
  type NoticeForm,
  sendsUntilAnswered,
} from "./inform";
import { expiryGap, liveAt, silenceAfterRestart, worstSilence } from "./resub";

type CalcInput = Record<string, unknown>;

function num(input: CalcInput, key: string): number {
  const v = input[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new TypeError(`${key} は数値で書いてください`);
  return v;
}
function setting(input: CalcInput): InformSetting {
  return { timeoutS: num(input, "timeout"), retries: num(input, "retries") };
}
function form(input: CalcInput): NoticeForm {
  const f = input.form;
  if (f !== "trap" && f !== "inform") throw new TypeError("form は trap か inform");
  return f;
}
const list = (input: CalcInput, key: string): number[] => {
  const v = input[key];
  if (v === undefined) return [];
  if (!Array.isArray(v) || !v.every((x) => typeof x === "number"))
    throw new TypeError(`${key} は数の配列です`);
  return v as number[];
};

export const NOTIFY_CALCS: Readonly<Record<string, (input: CalcInput) => number | string>> = {
  /** 2-7: sends of one notification with an answer while the receiver is stopped [down_from, down_to). */
  inform_sends: (input) =>
    sendsUntilAnswered(num(input, "first"), setting(input), {
      down: [num(input, "down_from"), num(input, "down_to")],
    }),
  /** 2-7: the most sends: the first and every retry. */
  inform_max_sends: (input) => maxSends(setting(input)),
  /** 2-7: seconds from the first send until the sender stops waiting for a Response. */
  inform_give_up_s: (input) => giveUpAt(0, setting(input)),
  /** 2-7: whether a notification first sent at `first` reaches a receiver stopped [down_from, down_to). */
  inform_acked: (input) =>
    deliver("inform", num(input, "first"), setting(input), {
      down: [num(input, "down_from"), num(input, "down_to")],
    }).acked
      ? "届く"
      : "届かない",
  /** 2-7: seconds from the first send to the last one, when none is answered. */
  inform_last_send_s: (input) => lastSendAt(0, setting(input)),
  /** 2-7: how many times the receiver gets the notification (sends or Responses lost on the way). */
  notice_received: (input) =>
    deliver(form(input), 0, setting(input), {
      lostSends: list(input, "lost_sends"),
      lostReplies: list(input, "lost_replies"),
    }).received,
  /** 2-8: whether a change at `change` (minutes from 9:00) is notified. */
  resub_notified: (input) =>
    liveAt(num(input, "change"), {
      renewMin: num(input, "renew"),
      lifetimeMin: num(input, "lifetime"),
      restartAt: input.restart === null || input.restart === undefined ? null : num(input, "restart"),
    })
      ? "届く"
      : "届かない",
  /** 2-8: minutes without a subscription after a restart. */
  resub_silence: (input) => silenceAfterRestart(num(input, "renew"), num(input, "restart")),
  /** 2-8: minutes without a subscription in each renewal longer than the lifetime. */
  resub_expiry_gap: (input) => expiryGap(num(input, "renew"), num(input, "lifetime")),
  /** 2-8: the longest wait after a restart for a renewal interval. */
  resub_worst_silence: (input) => worstSilence(num(input, "renew")),
};
