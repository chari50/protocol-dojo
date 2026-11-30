import { busyShare, busyWari } from "../../../engine";

/**
 * Unit 8-1 「読むだけでも危ない」: three scenes where the gateway's traffic disturbed
 * a building in operation. Each scene is joined first to its cause, then to how to stop
 * it. The 予想 asks how much of the controller's time the gateway's questions take
 * (src/engine/incident.ts).
 */

export type IncidentKey = "load" | "bcast" | "write";
/** A choice that belongs to no scene, so the last scene is not found by elimination (L-043). */
export type ChoiceKey = IncidentKey | "other";
export type Phase = "cause" | "stop";

/** The controller of 8-1 answers one question in this many seconds (the 触る scene and the 確認). */
export const SCENE_SECONDS = 0.05;
/** The points the scene reads, one question per point. */
export const SCENE_POINTS = 40;
/** The interval before and after the scene shortened it, s. */
export const SCENE_BEFORE = 60;
export const SCENE_AFTER = 2;

const fmt = (n: number) => String(n);
export const BEFORE_WARI = busyWari(SCENE_POINTS, SCENE_BEFORE, SCENE_SECONDS);
/** Seconds of each interval the controller spends answering the gateway: 40 × 0.05 = 2. */
export const BUSY_SECONDS = busyShare(SCENE_POINTS, 1, SCENE_SECONDS);
export const AFTER_WARI = busyWari(SCENE_POINTS, SCENE_AFTER, SCENE_SECONDS);

export interface IncidentScene {
  key: IncidentKey;
  /** Short name on the small tile. */
  label: string;
  /** What happened, as told on the card. */
  scene: string;
  /** Said once the cause is picked right. */
  causeNote: string;
  /** Said once the way to stop it is picked right. */
  stopNote: string;
}

export const CAUSES: Readonly<Record<ChoiceKey, string>> = {
  load: "問い合わせの回数が、制御盤の答えられる量を使い切った",
  bcast: "放送が、ネットワークの全部の機器に届き、一度に返事が返った",
  write: "書き込みで、機器の設定が変わった",
  other: "ゲートウェイの時計がずれた",
};

export const STOPS: Readonly<Record<ChoiceKey, string>> = {
  load: "読む間隔と点数を、管理者・監視メーカーと決める",
  bcast: "機器を探す放送は、試運転で、管理者と決めた時間に送る",
  write: "書き込みの機能を持たない、読み取り専用の作りにする",
  other: "ゲートウェイを毎日決まった時刻に再起動する",
};

export const INCIDENTS: readonly IncidentScene[] = [
  {
    key: "load",
    label: "間隔を縮めた",
    scene: `試運転のあと、ゲートウェイが制御盤の ${SCENE_POINTS}点を読む間隔を、${SCENE_BEFORE}秒から ${SCENE_AFTER}秒に縮めました。制御盤は1点の問い合わせに ${fmt(SCENE_SECONDS)}秒かかり、1つずつ答えます。中央監視の画面の更新が遅れ始めました。`,
    causeNote: `${SCENE_BEFORE}秒ごとなら、制御盤の時間の約 ${fmt(BEFORE_WARI)}割（${SCENE_BEFORE}秒のうち${fmt(BUSY_SECONDS)}秒）です。${SCENE_AFTER}秒ごとにすると、ゲートウェイだけで ${fmt(AFTER_WARI)}割を使います。中央監視の問い合わせに答える時間が残りません。`,
    stopNote:
      "設備の制御の機器は、処理の力に余裕が少なく、遅れに弱いものが多いです。間隔と点数は、相手と決めた値を守ります。",
  },
  {
    key: "bcast",
    label: "放送を繰り返した",
    scene:
      "運用中の建物で、機器の一覧を作り直すため、機器の番号の範囲を決めない Who-Is（つながっている機器を探す放送）を5分ごとに送りました。返事（I-Am）が集まるたびに、現場ネットの通信が混みました。",
    causeNote:
      "Who-Is は放送なので、ネットワークの全部の機器が受け取ります。番号の範囲を決めていないので、受け取った機器がそろって I-Am を返します。",
    stopNote:
      "機器を探す放送は、運用中はくり返し送りません。試運転のあとは、資料で確かめた機器の一覧を使い、放送を送らずに読みます。",
  },
  {
    key: "write",
    label: "書き込んだ",
    scene:
      "動きを確かめるつもりで、ゲートウェイから AHU-1 の設定温度に書き込みました。中央監視に出ている設定と食い違い、空調機が想定と違う温度で動きました。",
    causeNote:
      "書き込みは、読むのと違い、機器の設定や動きそのものを変えます。読むことの危なさと比べるために、書き込みの場面も1つ入れています。",
    stopNote: "書き込みの機能がなければ、誤って送ることもありません。",
  },
];

const ORDER: readonly ChoiceKey[] = ["load", "bcast", "write", "other"];
/** Choices in a fixed order that is not the order of the scenes' answers for every card. */
export const CAUSE_ORDER: readonly ChoiceKey[] = ["write", "other", "load", "bcast"];
export const STOP_ORDER: readonly ChoiceKey[] = ["bcast", "write", "other", "load"];

export interface IncidentProgress {
  /** Scenes whose cause was picked right. */
  causes: IncidentKey[];
  /** Scenes whose way to stop was picked right (always after the cause). */
  stopped: IncidentKey[];
  current: IncidentScene | null;
  phase: Phase;
  last: { scene: IncidentScene; phase: Phase; right: boolean; pick: ChoiceKey } | null;
  done: boolean;
}

const isKey = (x: unknown): x is ChoiceKey => typeof x === "string" && (ORDER as string[]).includes(x);

/** Scenes in order: the cause first, then how to stop it. Only the scene and phase being asked count. */
export function incidentProgress(actions: readonly Record<string, unknown>[]): IncidentProgress {
  const causes: IncidentKey[] = [];
  const stopped: IncidentKey[] = [];
  let last: IncidentProgress["last"] = null;
  const at = () => {
    const current = INCIDENTS.find((c) => !stopped.includes(c.key)) ?? null;
    const phase: Phase = current && causes.includes(current.key) ? "stop" : "cause";
    return { current, phase };
  };
  for (const a of actions) {
    const { current, phase } = at();
    if (!current || a.scene !== current.key || a.action !== phase || !isKey(a.pick)) continue;
    const right = a.pick === current.key;
    if (right) (phase === "cause" ? causes : stopped).push(current.key);
    last = { scene: current, phase, right, pick: a.pick };
  }
  const { current, phase } = at();
  return { causes, stopped, current, phase, last, done: current === null };
}

/** The feedback line after a pick. */
export function incidentFeedback(last: NonNullable<IncidentProgress["last"]>): string {
  const s = last.scene;
  if (last.right) return `そうです。${last.phase === "cause" ? s.causeNote : s.stopNote}`;
  if (last.phase === "cause")
    return `「${CAUSES[last.pick]}」は、この場面で起きたことと合いません。場面の文をもう一度読んで、選び直しましょう。`;
  return `「${STOPS[last.pick]}」では、この場面の原因は止まりません。原因を止めるものを選び直しましょう。`;
}

/** Versions of the 予想: the questions per interval and the time per question. */
export interface IncidentVariant {
  id: string;
  holdout?: boolean;
  /** Questions per interval. */
  n: number;
  /** Interval, s. */
  i: number;
  /** Seconds per question. */
  t: number;
}

export const INCIDENT_VARIANTS: readonly IncidentVariant[] = [
  { id: "8-1-a", n: 5, i: 2, t: 0.2 },
  { id: "8-1-b", n: 6, i: 2, t: 0.1 },
  { id: "8-1-h", n: 8, i: 4, t: 0.25, holdout: true },
];

export function incidentVars(v: IncidentVariant): Record<string, string> {
  const wari = busyWari(v.n, v.i, v.t);
  return {
    n: fmt(v.n),
    i: fmt(v.i),
    t: fmt(v.t),
    wari: fmt(wari),
    answer: `${wari}割です。${v.i}秒のうち、${v.n}回 × ${v.t}秒 ＝ ${fmt(busyShare(v.n, 1, v.t))}秒を、ゲートウェイへの返事に使います。制御盤は問い合わせに1つずつ答えるので、残りの時間で中央監視などに答えます。10割に近づくと、中央監視への返事が遅れます。`,
  };
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const INCIDENT_WORDS: readonly [string, string][] = [
  ["中央監視", "建物の設備をまとめて見て、操作する仕組みです。制御盤に問い合わせて値を集めます。"],
  ["現場ネット", "制御盤や機器をつなぐ、建物の中の設備のネットワークです。"],
  [
    "読む負荷",
    "問い合わせの数は、読む点数と読む頻度に比例して増えます。増えると、相手の機器と現場ネットが混みます。",
  ],
  [
    "放送",
    "宛先を決めずに、ネットワークの全部の機器へ1回で送る送り方です。BACnet では、ルーターなどを越えて、ほかのネットワークにも届くことがあります。",
  ],
];

/** Shown when all three scenes are joined (the 用語's word appears here first, L-013). */
export const INCIDENT_DONE =
  "読むだけの通信でも、遅れや止まりは、制御盤・中央監視・現場ネットへ広がります。つなぐ前に、影響範囲を管理者と確かめます。";

/**
 * The 触る screen as text for `npm run sheet`: ことば, each scene, the choices, and what
 * the screen says. Texts shown only after a right pick are under 「選んだあとに出る文」.
 */
export function incidentSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...INCIDENT_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    "場面のカードが次の順に1枚ずつ出ます。まず「原因は？」、次に「止め方は？」を、4つの中から選びます（どの場面にも当てはまらない選択肢が1つずつあります）。違うときは「選び直しましょう。」と返り、同じカードで選び直します。",
    "",
    `- 原因の選択肢: ${CAUSE_ORDER.map((k) => `「${CAUSES[k]}」`).join("・")}`,
    `- 止め方の選択肢: ${STOP_ORDER.map((k) => `「${STOPS[k]}」`).join("・")}`,
    "",
    ...INCIDENTS.map((c, i) => `${i + 1}. ${c.scene}`),
    "",
    "選んだあとに出る文（正しく選んだときだけ出ます）:",
    "",
    ...INCIDENTS.flatMap((c, i) => [
      `${i + 1}. 原因のあと: 「そうです。${c.causeNote}」`,
      `${i + 1}. 止め方のあと: 「そうです。${c.stopNote}」`,
    ]),
    "",
    `3枚とも終えると: 「3つの場面を、原因と止め方につなぎました。${INCIDENT_DONE}」`,
  ].join("\n");
}

/** The stage figures of 予想 and 確認 as text, for `npm run sheet` (L-053). */
export function incidentSheetStage(v: IncidentVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）:",
      "",
      "- 中央監視: 制御盤に問い合わせる",
      `- 制御盤: 1つずつ答える・1回 ${fmt(v.t)}秒`,
      `- ゲートウェイ: ${fmt(v.i)}秒ごとに${fmt(v.n)}回`,
    ].join("\n");
  return [
    "画面の図（確認の上に出ます）: 触るでつないだ3つの場面",
    "",
    ...INCIDENTS.map((c, i) => `- ${i + 1}. ${c.label}（原因と止め方をつないだ）`),
  ].join("\n");
}
