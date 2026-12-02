import { type Delivery, deliver, type InformSetting, maxSends, type NoticeForm } from "../../../engine";

/**
 * Unit 2-7: a notification with an answer next to one without. The 予想 asks how many times
 * UPS-1 sends a notification with an answer to a receiver that is stopped for a while and comes
 * back. 触る loses one notification or one answer on the way (the receiver is never stopped
 * there: the 確認's 30-minute stop is not shown, L-117). Every number comes from
 * src/engine/inform.ts.
 *
 * UPS-1 is the UPS of 1-7・3-8・4-8 (192.0.2.40). The term's word is kept off the 予想, 触る and
 * the figures; product facts (facility-point-gateway receives no notification) are on the
 * product card and in mentor_note.
 */

export const UPS1 = { name: "UPS-1", host: "192.0.2.40" } as const;

// ---------------------------------------------------------------- 予想

export interface InformVariant {
  id: string;
  holdout?: boolean;
  /** Seconds after the receiver stopped that UPS-1 sends. */
  first: number;
  setting: InformSetting;
  /** The receiver is stopped from 0 until this second (back at it). */
  downTo: number;
}

export const INFORM_VARIANTS: readonly InformVariant[] = [
  // The answer is never the retry limit nor the most sends (L-268): a guess from the setting fails.
  { id: "2-7-a", first: 5, setting: { timeoutS: 15, retries: 5 }, downTo: 40 },
  { id: "2-7-b", first: 2, setting: { timeoutS: 10, retries: 8 }, downTo: 45 },
  { id: "2-7-h", holdout: true, first: 5, setting: { timeoutS: 20, retries: 7 }, downTo: 70 },
];

export function predictRun(v: InformVariant): Delivery {
  return deliver("inform", v.first, v.setting, { down: [0, v.downTo] });
}

/** The answer, the count that forgets the send that got through, the retry limit and the most sends. */
export function predictNumbers(v: InformVariant): { right: number; w1: number; lim: number; max: number } {
  const right = predictRun(v).attempts.length;
  return { right, w1: right - 1, lim: v.setting.retries, max: maxSends(v.setting) };
}

export function informVars(v: InformVariant): Record<string, string> {
  const run = predictRun(v);
  const { right, w1, lim, max } = predictNumbers(v);
  const times = run.attempts.map((a) => String(a.t)).join("・");
  const last = run.attempts.at(-1)?.t ?? 0;
  return {
    right: String(right),
    w1: String(w1),
    lim: String(lim),
    max: String(max),
    downTo: String(v.downTo),
    answer: `${right}回です。UPS-1 は ${times}秒に送りました。受け手は ${v.downTo}秒に戻り、${last}秒に送った${right}回目が届いて、返事が返りました。返事が来たので、UPS-1 はそこで送るのをやめます。送り直しの上限（${lim}回）は使いきっていません。次の画面で、返事のある通知と Trap を比べましょう。`,
  };
}

export function predictFacts(v: InformVariant): string[] {
  return [
    "通知の形: 受け手が、受け取ったら返事（Response）を返す形",
    `UPS-1 の設定: 返事を${v.setting.timeoutS}秒待ち、来なければ同じ通知を送り直す。送り直しは${v.setting.retries}回まで（最初の1回と合わせて${maxSends(v.setting)}回まで）`,
    "送り直す間隔は、この UPS-1 では毎回同じ",
    `受け手: 0〜${v.downTo}秒は止まっていて、${v.downTo}秒に戻る`,
    `UPS-1 が最初に送るのは ${v.first}秒（電池運転に切り替わったとき）`,
    "返事は、受け手が受け取ったのと同じ時刻に届く（通信の遅れは考えない）",
    "数え方: 最初の1回も、届いた回も数える",
  ];
}

// ---------------------------------------------------------------- 触る

export const TOUCH_SETTING: InformSetting = { timeoutS: 10, retries: 2 };

export type LoseKey = "send" | "reply";
export const FORMS: readonly NoticeForm[] = ["trap", "inform"];
export const LOSES: readonly LoseKey[] = ["send", "reply"];
export const FORM_LABEL: Record<NoticeForm, string> = { trap: "Trap", inform: "返事のある通知" };
export const LOSE_LABEL: Record<LoseKey, string> = { send: "通知が1つ消える", reply: "返事が1つ消える" };

export type TaskKey = "trapSend" | "informSend" | "informReply";
export const TASKS: readonly {
  key: TaskKey;
  form: NoticeForm;
  lose: LoseKey;
  label: string;
  doneText: string;
}[] = [
  {
    key: "trapSend",
    form: "trap",
    lose: "send",
    label: "Trap で、通知が1つ消える",
    doneText: "消えた通知は、送り直されませんでした。",
  },
  {
    key: "informSend",
    form: "inform",
    lose: "send",
    label: "返事のある通知で、通知が1つ消える",
    doneText: "UPS-1 が送り直し、2回目で受け手に届きました。",
  },
  {
    key: "informReply",
    form: "inform",
    lose: "reply",
    label: "返事のある通知で、返事が1つ消える",
    doneText: "受け手に、同じ通知が2回届きました。",
  },
];

export interface InformSim {
  form: NoticeForm | null;
  lose: LoseKey | null;
  tasks: Record<TaskKey, boolean>;
  done: boolean;
}

export function informSim(actions: readonly Record<string, unknown>[]): InformSim {
  let form: NoticeForm | null = null;
  let lose: LoseKey | null = null;
  const tasks: Record<TaskKey, boolean> = { trapSend: false, informSend: false, informReply: false };
  for (const a of actions) {
    if (a.action === "form" && (a.to === "trap" || a.to === "inform")) form = a.to;
    else if (a.action === "lose" && (a.to === "send" || a.to === "reply")) lose = a.to;
    else continue;
    for (const t of TASKS) if (t.form === form && t.lose === lose) tasks[t.key] = true;
  }
  return { form, lose, tasks, done: Object.values(tasks).every(Boolean) };
}

export function touchRun(form: NoticeForm, lose: LoseKey): Delivery {
  return deliver(form, 0, TOUCH_SETTING, lose === "send" ? { lostSends: [0] } : { lostReplies: [0] });
}

/** The lines of what happened, in time order, as the screen shows them. */
export function runLines(form: NoticeForm, lose: LoseKey): string[] {
  const run = touchRun(form, lose);
  const out: string[] = [];
  run.attempts.forEach((a, i) => {
    out.push(`${a.t}秒 UPS-1 → 受け手 通知（${i + 1}回目）: ${a.reached ? "届いた" : "途中で消えた"}`);
    if (form === "inform" && a.reached)
      out.push(`${a.t}秒 受け手 → UPS-1 返事: ${a.answered ? "届いた" : "途中で消えた"}`);
  });
  if (form === "trap") out.push("Trap には、受け手の返事はありません");
  return out;
}

/** What the scene says after the run. */
export function runNote(form: NoticeForm, lose: LoseKey): string {
  const run = touchRun(form, lose);
  const wait = TOUCH_SETTING.timeoutS;
  if (form === "trap")
    return lose === "send"
      ? "UPS-1 は1回送っただけです。通知は途中で消え、受け手には届きませんでした。UPS-1 も受け手も、消えたことを知りません。"
      : `（ためすことの外です）Trap には受け手の返事がないので、消える返事はありません。通知は1回で受け手に届きました（受け手に届いた数: ${run.received}回）。`;
  if (lose === "send")
    return `1回目は途中で消えました。返事が来ないので、UPS-1 は${wait}秒後に送り直し、${run.attempts.length}回目で受け手に届きました（受け手に届いた数: ${run.received}回）。`;
  return `1回目は受け手に届きましたが、返事が途中で消えました。UPS-1 は${wait}秒後に送り直したので、受け手には同じ通知が${run.received}回届きました。2回目は、1回目と同じ番号の付いた同じ通知です。受け手は番号で見分けて、2回目を捨てられます。`;
}

export const INFORM_WORDS: readonly [string, string][] = [
  ["Trap", "2-3 で見た、機器が送りっぱなしにする通知です。受け手は返事をしません。"],
  [
    "返事のある通知",
    "受け手が、通知を受け取ったら返事（Response）を返す形です。UPS-1 は返事を待ち、来なければ同じ通知を送り直します。",
  ],
  [
    "UPS-1 の設定（この場面）",
    `返事を${TOUCH_SETTING.timeoutS}秒待ち、来なければ送り直します。送り直しは${TOUCH_SETTING.retries}回まで（最初の1回と合わせて${maxSends(TOUCH_SETTING)}回まで）です。`,
  ],
  [
    "受け手",
    "UPS-1 が通知を送る相手です。この場面では、通知を受けるプログラムが1つ、止まらずに動いています。返事は、通知を受け取ったのと同じ時刻に返るとしています（通信の遅れは考えません）。",
  ],
];

export const INFORM_DONE =
  "返事のある通知は、返事が来るまで送り直されました。Trap は送り直されませんでした。";

export const INFORM_PRODUCT =
  "製品の例: この道場が手本にしている facility-point-gateway（GitHub で公開されている、読み取り専用のゲートウェイ）は、Trap も返事のある通知も受けません。UDP の 162 番（通知を受ける窓口の番号）で通知を待つと、外から入れる入口が1つ増えるので、今は入れていません。SNMP の機器は、点ごとの間隔で Get を送って読みに行きます。読みに行った回ごとに、その時点の状態が分かります。";

// ---------------------------------------------------------------- figures

export const CHECK_FACTS: readonly string[] = [
  "UPS-1 の設定: 返事を15秒待ち、送り直しは3回まで",
  "受け手: 毎月1回、更新のために30分止める",
  "知りたいこと: 電池運転への切り替え",
];

export function informSheetStage(v: InformVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return ["画面の図（問いの上に出ます）: 場面", "", ...predictFacts(v).map((f) => `- ${f}`)].join("\n");
  return ["画面の図（確認の上に出ます）: 質問の場面", "", ...CHECK_FACTS.map((f) => `- ${f}`)].join("\n");
}

export function informSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...INFORM_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面の図: ${UPS1.name}（${UPS1.host}）と受け手。0秒に UPS-1 が通知を送る。選ぶと、送った通知と返事が時刻の順に1行ずつ出る。`,
    "",
    `操作: 通知の形（${FORMS.map((f) => FORM_LABEL[f]).join("・")}）と、消えるもの（${LOSES.map((l) => LOSE_LABEL[l]).join("・")}）を選ぶ。`,
    "",
    `ためすこと（${TASKS.length}つ）:`,
    "",
    ...TASKS.map((t, i) => `${i + 1}. ${t.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...FORMS.flatMap((f) =>
      LOSES.map(
        (l) => `- ${FORM_LABEL[f]}・${LOSE_LABEL[l]}: ${runLines(f, l).join(" / ")}「${runNote(f, l)}」`,
      ),
    ),
    ...TASKS.map((t) => `- ${t.label}: 「${t.doneText}」`),
    `- 全部終えると: 「${INFORM_DONE}」`,
  ].join("\n");
}
