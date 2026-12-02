import { clock9, liveAt, nextSubscribeAfter, type ResubRun, resubRun, subscribeTimes } from "../../../engine";

/**
 * Unit 2-8: AHU-1's 還気温度 by COV (BACnet device 1201 at 192.0.2.21, analog-input 3, as in
 * 1-7・3-5; COV_Increment 0.5℃ and a 3600 s lifetime as in 2-4's 確認). The 予想 asks whether a
 * change after a restart of the controller is notified; 触る picks how often the gateway
 * subscribes again and whether the controller restarts at 9:28, and draws 9:00〜11:00. Every
 * time comes from src/engine/resub.ts (minutes from 9:00).
 *
 * The scene's controller keeps no subscription across a restart (a premise, said on every figure:
 * whether a device keeps them is a device choice). The term's word is kept off the 予想, 触る and
 * the figures; product facts (facility-point-gateway subscribes to nothing) are on the product
 * card and in mentor_note.
 */

export const AHU1 = { name: "AHU-1", device: 1201, host: "192.0.2.21", object: "analog-input 3" } as const;
export const LIFETIME_MIN = 60;
export const LIFETIME_S = LIFETIME_MIN * 60;
export const INCREMENT = "0.5℃";

// ---------------------------------------------------------------- 予想

export interface ResubVariant {
  id: string;
  holdout?: boolean;
  renew: number;
  restart: number;
  change: number;
}

export const RESUB_VARIANTS: readonly ResubVariant[] = [
  { id: "2-8-a", renew: 50, restart: 20, change: 35 },
  { id: "2-8-b", renew: 30, restart: 10, change: 45 },
  { id: "2-8-h", holdout: true, renew: 40, restart: 50, change: 65 },
];

/** The end of the 予想 figure's list of subscribes (10:50 included). */
const PREDICT_END = 120;

export function predictNotified(v: ResubVariant): boolean {
  return liveAt(v.change, { renewMin: v.renew, lifetimeMin: LIFETIME_MIN, restartAt: v.restart });
}

export function resubVars(v: ResubVariant): Record<string, string> {
  const ok = predictNotified(v);
  const next = clock9(nextSubscribeAfter(v.restart, v.renew));
  const restart = clock9(v.restart);
  const change = clock9(v.change);
  const answer = ok
    ? `届きます。このゲートウェイは再起動に気づきませんが、決めた間隔どおり ${next} に購読し直しています。${restart} の再起動で消えた購読は、そこで戻りました。${change} は、そのあとの変化です。${next} に購読し直した直後にも、いまの値の通知が1回届いています。次の画面で、購読し直す間隔を変えてみましょう。`
    : `届きません。このゲートウェイは再起動に気づかないので、${restart} の再起動で購読の記録が消えても、次に購読し直すのは決めた間隔どおり ${next} です。${change} の変化は、その間に起きています。${next} に購読し直すと、直後にいまの値の通知が1回届きます。次の画面で、購読し直す間隔を変えてみましょう。`;
  return {
    change,
    right: ok ? "届く" : "届かない",
    wrong: ok ? "届かない" : "届く",
    answer,
  };
}

export function predictFacts(v: ResubVariant): string[] {
  return [
    `${AHU1.name}（BACnet の機器 ${AHU1.device}）の還気温度を COV で購読。幅は ${INCREMENT}（この幅以上変わったら通知する。制御盤の側の設定）、購読の期限は ${LIFETIME_S}秒`,
    `ゲートウェイは 9:00 に購読し、${v.renew}分ごとに購読し直す（${subscribeTimes(v.renew, PREDICT_END).map(clock9).join("・")}）`,
    `制御盤は ${clock9(v.restart)} に再起動する。再起動すると、購読の記録を持ち越さない（制御盤の取扱説明書）`,
    `${clock9(v.change)} に、還気温度が幅以上変わる`,
  ];
}

// ---------------------------------------------------------------- 触る

export const TOUCH_END = 120;
/** Never on a subscribe minute nor a change minute (L-269); resubRun throws if it were. */
export const TOUCH_RESTART = 28;
/** The 還気温度 changes by more than the increment every 10 minutes from 9:05 to 10:45. */
export const TOUCH_CHANGES: readonly number[] = Array.from({ length: 11 }, (_, i) => 5 + i * 10);
export const RENEWS: readonly number[] = [50, 20];

export type TaskKey = "r50" | "r20" | "n20";
export const TASKS: readonly { key: TaskKey; renew: number; restart: boolean; label: string }[] = [
  { key: "r50", renew: 50, restart: true, label: `50分ごと・${clock9(TOUCH_RESTART)} に再起動` },
  { key: "r20", renew: 20, restart: true, label: `20分ごと・${clock9(TOUCH_RESTART)} に再起動` },
  { key: "n20", renew: 20, restart: false, label: "20分ごと・再起動なし" },
];

export interface ResubSim {
  renew: number;
  restart: boolean;
  tasks: Record<TaskKey, boolean>;
  done: boolean;
}

export function resubSim(actions: readonly Record<string, unknown>[]): ResubSim {
  let renew = 50;
  let restart = false;
  const tasks: Record<TaskKey, boolean> = { r50: false, r20: false, n20: false };
  for (const a of actions) {
    if (a.action === "renew" && typeof a.to === "number" && RENEWS.includes(a.to)) renew = a.to;
    else if (a.action === "restart" && typeof a.to === "boolean") restart = a.to;
    else continue;
    for (const t of TASKS) if (t.renew === renew && t.restart === restart) tasks[t.key] = true;
  }
  return { renew, restart, tasks, done: Object.values(tasks).every(Boolean) };
}

export function touchRun(renew: number, restart: boolean): ResubRun {
  return resubRun({
    renewMin: renew,
    lifetimeMin: LIFETIME_MIN,
    restartAt: restart ? TOUCH_RESTART : null,
    changes: TOUCH_CHANGES,
    endMin: TOUCH_END,
  });
}

/** What the timeline says, from the engine's run. */
export function resubNote(renew: number, restart: boolean): string {
  const run = touchRun(renew, restart);
  const subs = run.subscribes.slice(1).map(clock9).join("・");
  if (!run.silence)
    return `${TOUCH_CHANGES.length}回の変化が、どれも通知で届きました。購読し直した ${subs} の直後にも、いまの値の通知が1回ずつ届いています。`;
  const { from, to } = run.silence;
  const last = run.notified.filter((t) => t < from).at(-1);
  const lastText = last === undefined ? "" : `（最後に届いた通知は ${clock9(last)} の変化です）`;
  return `${clock9(from)} の再起動から、購読し直した ${clock9(to)} まで ${to - from}分、購読が消えていました${lastText}。届かなかった変化: ${run.missed.map(clock9).join("・")}。${clock9(to)} に購読し直した直後に、いまの値の通知が1回届きました。`;
}

export function taskDone(key: TaskKey): string {
  const t = TASKS.find((x) => x.key === key);
  if (!t) return "";
  const run = touchRun(t.renew, t.restart);
  if (!run.silence)
    return `どの変化も届きました。購読し直しても、通知は途切れません。${t.renew}分ごとにすると、購読の申し込みは50分ごとの${50 / t.renew}倍になります。`;
  return `${run.missed.map(clock9).join("・")} の変化は届かず、${clock9(run.silence.to)} に購読し直すと戻りました。`;
}

export const RESUB_WORDS: readonly [string, string][] = [
  [
    "購読し直す",
    "期限が来る前に、同じ購読をもう一度申し込みます。申し込むと、直後にいまの値の通知が1回届きます。",
  ],
  [
    AHU1.name,
    `BACnet の機器 ${AHU1.device}（${AHU1.host}）です。還気温度（${AHU1.object}）の幅は ${INCREMENT}。この制御盤は、再起動すると購読の記録を持ち越しません（制御盤の取扱説明書に書いてあります）。`,
  ],
  [
    "この場面",
    `問いとは別の日です。購読の期限は ${LIFETIME_S}秒。還気温度は ${clock9(TOUCH_CHANGES[0] ?? 0)} から10分ごとに、幅以上変わります。再起動は ${clock9(TOUCH_RESTART)} で、すぐに動き出します。BACnet/IP は UDP で、つながりを保たないので、このゲートウェイは制御盤の再起動に気づきません。機器によっては、制御盤が起動したときに自分から出す知らせを合図に、すぐ購読し直す作りもあります。`,
  ],
  [
    "通知の形",
    "通知には、2-7 で見た返事のある形と、返事のない形があり、どちらにするかは購読を申し込むときに選びます。どちらの形でも、購読が消えると通知は来ません。",
  ],
];

export const RESUB_DONE = "再起動のあとは、次に購読し直すまで、通知が来ませんでした。";

export const RESUB_PRODUCT =
  "製品の例: この道場が手本にしている facility-point-gateway（GitHub で公開されている、読み取り専用のゲートウェイ）は、COV の購読をしません。SubscribeCOV は制御盤に購読の記録を残すので、機器に書き込む操作がないかを調べるプログラムの検査で禁じています。点は決まった間隔で ReadProperty（値を読みに行く要求）で読みに行くので、制御盤が再起動しても、次に読みに行った回から値が届きます。読めなかった回は、既定では値に「通信の失敗で読めなかった」印を付けて送ります。";

// ---------------------------------------------------------------- figures

/** The 確認 uses other numbers than 2-4's 確認 (3600 s, every 50 minutes). */
export const CHECK_LIFETIME_S = 1800;
export const CHECK_FACTS: readonly string[] = [
  `${AHU1.name} の還気温度（COV）。購読の期限: ${CHECK_LIFETIME_S}秒`,
  "制御盤: 停電のあとに再起動することがある。再起動すると、購読の記録を持ち越さない",
  "求めること: 通知が止まっても、30分以内に戻す",
];

export function resubSheetStage(v: ResubVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return ["画面の図（問いの上に出ます）: 場面", "", ...predictFacts(v).map((f) => `- ${f}`)].join("\n");
  return ["画面の図（確認の上に出ます）: 質問の場面", "", ...CHECK_FACTS.map((f) => `- ${f}`)].join("\n");
}

export function resubSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...RESUB_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    "画面の図: 9:00〜11:00 の時間の線。3つの段（購読・変化・通知）に、購読した時刻、再起動、還気温度が変わった時刻、届いた通知を印で描く。通知が来ない間は色を付ける。図の下に、印の意味（凡例）が出る。",
    "",
    `操作: 購読し直す間隔（${RENEWS.map((r) => `${r}分ごと`).join("・")}）と、制御盤の再起動（なし・${clock9(TOUCH_RESTART)} に再起動）を選ぶ。はじめは 50分ごと・再起動なし。`,
    "",
    `ためすこと（${TASKS.length}つ）:`,
    "",
    ...TASKS.map((t, i) => `${i + 1}. ${t.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...RENEWS.flatMap((r) =>
      [false, true].map(
        (x) =>
          `- ${r}分ごと・${x ? `${clock9(TOUCH_RESTART)} に再起動` : "再起動なし"}: 「${resubNote(r, x)}」`,
      ),
    ),
    ...TASKS.map((t) => `- ${t.label}: 「${taskDone(t.key)}」`),
    `- 全部終えると: 「${RESUB_DONE}」`,
  ].join("\n");
}
