import type { TestVector } from "./vectors";

/**
 * Test vectors of units 2-7 and 2-8, spread into TEST_VECTORS. Worked by hand:
 *
 * - 2-7: a notification with an answer is sent at first, first + timeout, first + 2·timeout, …
 *   at most retries + 1 times, and stops at the first send the receiver answers (RFC 3416
 *   §4.2.7, RFC 3413 §3.3). A send while the receiver is stopped [from, to) is lost.
 *   SNMP-TARGET-MIB defaults: 15 s, 3 retries → 4 sends, given up 60 s after the first.
 * - 2-8: subscribes at 0, renew, 2·renew … (minutes from 9:00); a restart wipes the live
 *   subscription until the next subscribe.
 */
export const NOTIFY_VECTORS: readonly TestVector[] = [
  // ---- 2-7 予想: sends until the stopped receiver is back and answers
  {
    id: "inform-sends-a",
    calc: "inform_sends",
    input: { first: 5, timeout: 15, retries: 5, down_from: 0, down_to: 40 },
    expected: 4,
    note: "5・20・35 秒は止まっている間、50 秒で届いて返事 → 4回（上限5回・最大6回とは違う数）",
  },
  {
    id: "inform-sends-b",
    calc: "inform_sends",
    input: { first: 2, timeout: 10, retries: 8, down_from: 0, down_to: 45 },
    expected: 6,
    note: "2・12・22・32・42 秒は止まっている間、52 秒で届く → 6回（上限8回・最大9回とは違う数）",
  },
  {
    id: "inform-sends-h",
    calc: "inform_sends",
    input: { first: 3, timeout: 20, retries: 7, down_from: 0, down_to: 70 },
    expected: 5,
    note: "3・23・43・63 秒は止まっている間、83 秒で届く → 5回（最初の3秒・上限7回・最大8回とは違う数）",
  },
  {
    id: "inform-sends-back-exactly",
    calc: "inform_sends",
    input: { first: 0, timeout: 20, retries: 5, down_from: 0, down_to: 40 },
    expected: 3,
    note: "40 秒ちょうどに戻った受け手は、40 秒の送り直しを受ける（止まっている間は 40 を含まない）",
  },
  {
    id: "inform-max-a",
    calc: "inform_max_sends",
    input: { timeout: 15, retries: 5 },
    expected: 6,
    note: "1 + 5",
  },
  {
    id: "inform-max-b",
    calc: "inform_max_sends",
    input: { timeout: 10, retries: 8 },
    expected: 9,
    note: "1 + 8",
  },
  {
    id: "inform-max-h",
    calc: "inform_max_sends",
    input: { timeout: 20, retries: 7 },
    expected: 8,
    note: "1 + 7",
  },
  // ---- 2-7 確認: the SNMP-TARGET-MIB defaults
  {
    id: "inform-default-max",
    calc: "inform_max_sends",
    input: { timeout: 15, retries: 3 },
    expected: 4,
    note: "snmpTargetAddrRetryCount 3 → 最初の1回と送り直し3回",
  },
  {
    id: "inform-default-give-up",
    calc: "inform_give_up_s",
    input: { timeout: 15, retries: 3 },
    expected: 60,
    note: "0・15・30・45 秒に送り、45 秒の分の返事を 60 秒まで待ってやめる",
  },
  {
    id: "inform-default-last-send",
    calc: "inform_last_send_s",
    input: { timeout: 15, retries: 3 },
    expected: 45,
    note: "最後に送るのは 45 秒。戻る 45 秒前より後に出た通知は、戻ったあとの送り直しで届く",
  },
  {
    id: "inform-default-back-in-60",
    calc: "inform_acked",
    input: { first: 0, timeout: 15, retries: 3, down_from: 0, down_to: 60 },
    expected: "届かない",
    note: "戻る1分前に出た通知: 0・15・30・45 秒に送り、最後も戻る15秒前",
  },
  {
    id: "inform-default-back-in-45-acked",
    calc: "inform_acked",
    input: { first: 0, timeout: 15, retries: 3, down_from: 0, down_to: 45 },
    expected: "届く",
    note: "戻る45秒前に出た通知は、45 秒の4回目で届く",
  },
  {
    id: "inform-default-back-at-45",
    calc: "inform_sends",
    input: { first: 0, timeout: 15, retries: 3, down_from: 0, down_to: 45 },
    expected: 4,
    note: "戻る 45 秒前に出た通知は、45 秒の4回目で届く",
  },
  // ---- 2-7 触る: 10 秒待ち・送り直し2回まで
  {
    id: "notice-trap-lost",
    calc: "notice_received",
    input: { form: "trap", timeout: 10, retries: 2, lost_sends: [0] },
    expected: 0,
    note: "Trap は1回だけ送られ、途中で消えると届かない",
  },
  {
    id: "notice-inform-lost",
    calc: "notice_received",
    input: { form: "inform", timeout: 10, retries: 2, lost_sends: [0] },
    expected: 1,
    note: "1回目が消え、10 秒後の2回目が届く",
  },
  {
    id: "notice-inform-reply-lost",
    calc: "notice_received",
    input: { form: "inform", timeout: 10, retries: 2, lost_replies: [0] },
    expected: 2,
    note: "1回目は届くが返事が消え、送り直した2回目も届く → 受け手には2回",
  },
  {
    id: "notice-trap-reply-lost",
    calc: "notice_received",
    input: { form: "trap", timeout: 10, retries: 2, lost_replies: [0] },
    expected: 1,
    note: "Trap に返事はないので、返事が消える場面は起きず、1回届く",
  },
  {
    id: "inform-touch-max",
    calc: "inform_max_sends",
    input: { timeout: 10, retries: 2 },
    expected: 3,
    note: "1 + 2",
  },
  // ---- 2-8 予想
  {
    id: "resub-a",
    calc: "resub_notified",
    input: { renew: 50, lifetime: 60, restart: 20, change: 35 },
    expected: "届かない",
    note: "9:20 の再起動から 9:50 に購読し直すまでの 9:35",
  },
  {
    id: "resub-b",
    calc: "resub_notified",
    input: { renew: 30, lifetime: 60, restart: 10, change: 45 },
    expected: "届く",
    note: "9:10 の再起動のあと 9:30 に購読し直しているので 9:45 は届く",
  },
  {
    id: "resub-h",
    calc: "resub_notified",
    input: { renew: 40, lifetime: 60, restart: 50, change: 65 },
    expected: "届かない",
    note: "9:50 の再起動から 10:20 に購読し直すまでの 10:05",
  },
  {
    id: "resub-a-no-restart",
    calc: "resub_notified",
    input: { renew: 50, lifetime: 60, restart: null, change: 35 },
    expected: "届く",
    note: "再起動がなければ 9:35 は届く（近い誤り: 再起動でも購読が残る）",
  },
  {
    id: "resub-expired",
    calc: "resub_notified",
    input: { renew: 90, lifetime: 60, restart: null, change: 70 },
    expected: "届かない",
    note: "期限 60分より長い間隔では、10:00〜10:30 は購読が切れている",
  },
  // ---- 2-8 触る
  {
    id: "resub-silence-50",
    calc: "resub_silence",
    input: { renew: 50, restart: 28 },
    expected: 22,
    note: "9:28 の再起動から 9:50 まで",
  },
  {
    id: "resub-silence-20",
    calc: "resub_silence",
    input: { renew: 20, restart: 28 },
    expected: 12,
    note: "9:28 の再起動から 9:40 まで",
  },
  // ---- 2-8 確認
  {
    id: "resub-touch-35-missed",
    calc: "resub_notified",
    input: { renew: 50, lifetime: 60, restart: 28, change: 35 },
    expected: "届かない",
    note: "触るの 9:35 の変化は、9:28 の再起動から 9:50 までの間",
  },
  {
    id: "resub-touch-55-notified",
    calc: "resub_notified",
    input: { renew: 50, lifetime: 60, restart: 28, change: 55 },
    expected: "届く",
    note: "9:50 に購読し直したあとの 9:55 は届く（変化は購読し直す時刻と重ねない）",
  },
  {
    id: "resub-gap-70",
    calc: "resub_expiry_gap",
    input: { renew: 70, lifetime: 60 },
    expected: 10,
    note: "期限の 60分が切れてから、70分に購読し直すまで毎回10分",
  },
  {
    id: "resub-gap-50",
    calc: "resub_expiry_gap",
    input: { renew: 50, lifetime: 60 },
    expected: 0,
    note: "期限より短い間隔なら切れ目はない",
  },
  {
    id: "resub-gap-40",
    calc: "resub_expiry_gap",
    input: { renew: 40, lifetime: 30 },
    expected: 10,
    note: "2-8 確認: 期限の 30分が切れてから、40分に購読し直すまで毎回10分",
  },
  {
    id: "resub-worst-40",
    calc: "resub_worst_silence",
    input: { renew: 40 },
    expected: 40,
    note: "2-8 確認: 40分ごとでは、再起動のあと最長40分（30分を超える）",
  },
  {
    id: "resub-worst-25",
    calc: "resub_worst_silence",
    input: { renew: 25 },
    expected: 25,
    note: "2-8 確認の正しい指示: 25分ごとなら、再起動のあとも長くても25分",
  },
  {
    id: "resub-worst-70",
    calc: "resub_worst_silence",
    input: { renew: 70 },
    expected: 70,
    note: "70分ごとでは、再起動のあと最長70分（1時間を超える）",
  },
  {
    id: "resub-worst-50",
    calc: "resub_worst_silence",
    input: { renew: 50 },
    expected: 50,
    note: "購読し直した直後の再起動は、次の購読し直しまで50分近く待つ",
  },
];
