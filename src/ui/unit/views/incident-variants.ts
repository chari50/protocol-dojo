import { busyWari } from "../../../engine";

/**
 * Unit 8-1 「読むだけでも危ない」: three scenes where the gateway's traffic disturbed
 * a building in operation. Each scene is joined first to its cause, then to how to stop
 * it. The 予想 asks how much of the controller's time the gateway's questions take
 * (src/engine/incident.ts).
 */

export type IncidentKey = "load" | "bcast" | "write";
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

export const CAUSES: Readonly<Record<IncidentKey, string>> = {
  load: "問い合わせの回数が、制御盤の答えられる量に近づいた",
  bcast: "放送が、同じサブネットの全部の機器に届いた",
  write: "書き込みで、機器の設定が変わった",
};

export const STOPS: Readonly<Record<IncidentKey, string>> = {
  load: "読む間隔と点数を、管理者・監視メーカーと決める",
  bcast: "機器を探す放送は、試運転で、管理者と決めた時間に送る",
  write: "書き込みの機能を持たない、読み取り専用の作りにする",
};

export const INCIDENTS: readonly IncidentScene[] = [
  {
    key: "load",
    label: "間隔を縮めた",
    scene: `試運転のあと、制御盤の ${SCENE_POINTS}点を読む間隔を、${SCENE_BEFORE}秒から ${SCENE_AFTER}秒に縮めました。制御盤は1点の問い合わせに ${fmt(SCENE_SECONDS)}秒かかり、1つずつ答えます。中央監視の画面の更新が遅れ始めました。`,
    causeNote: `${SCENE_BEFORE}秒ごとなら、制御盤の時間の約 ${fmt(BEFORE_WARI)}割です。${SCENE_AFTER}秒ごとにすると ${fmt(AFTER_WARI)}割を使い、中央監視の問い合わせに答える時間が残りません。`,
    stopNote:
      "設備の制御の機器は、処理の力に余裕が少なく、遅れに弱いものが多いです。間隔と点数は、相手と決めた値を守ります。",
  },
  {
    key: "bcast",
    label: "放送を繰り返した",
    scene:
      "運用中の建物で、機器の一覧を作り直すため、範囲を決めない Who-Is を5分ごとに送りました。返事が集まるたびに、現場ネットの通信が混みました。",
    causeNote:
      "Who-Is は放送なので、同じサブネットの全部の機器が受け取り、返事をする機器が一度に返事をします。",
    stopNote: "運用中は、資料で確かめた機器を、決めた間隔で読みます。",
  },
  {
    key: "write",
    label: "書き込んだ",
    scene:
      "動きを確かめるつもりで、ゲートウェイから AHU-1 の設定温度に書き込みました。中央監視に出ている設定と食い違い、空調機が想定と違う温度で動きました。",
    causeNote: "書き込みは、読むのと違い、機器の設定や動きそのものを変えます。",
    stopNote: "書き込みの機能がなければ、誤って送ることもありません。",
  },
];

const ORDER: readonly IncidentKey[] = ["load", "bcast", "write"];
/** Choices in a fixed order that is not the order of the scenes' answers for every card. */
export const CAUSE_ORDER: readonly IncidentKey[] = ["write", "load", "bcast"];
export const STOP_ORDER: readonly IncidentKey[] = ["bcast", "write", "load"];

export interface IncidentProgress {
  /** Scenes whose cause was picked right. */
  causes: IncidentKey[];
  /** Scenes whose way to stop was picked right (always after the cause). */
  stopped: IncidentKey[];
  current: IncidentScene | null;
  phase: Phase;
  last: { scene: IncidentScene; phase: Phase; right: boolean; pick: IncidentKey } | null;
  done: boolean;
}

const isKey = (x: unknown): x is IncidentKey => typeof x === "string" && (ORDER as string[]).includes(x);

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
  return `「${STOPS[last.pick]}」は、ほかの場面の止め方です。この場面の原因を止めるものを選び直しましょう。`;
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
    answer: `${wari}割です。${v.n}回 × ${v.t}秒 ÷ ${v.i}秒 で計算します。制御盤は問い合わせに1つずつ答えるので、残りの時間で中央監視などに答えます。10割に近づくと、中央監視への返事が遅れます。`,
  };
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const INCIDENT_WORDS: readonly [string, string][] = [
  ["中央監視", "建物の設備をまとめて見て、操作する仕組みです。制御盤に問い合わせて値を集めます。"],
  ["読む負荷", "読む回数は、点数×回数です。増えると、相手の機器と現場ネットが混みます。"],
  ["放送", "同じサブネットの全部の機器に、1回で送る送り方です。"],
];

/** Shown when all three scenes are joined (the 用語's word appears here first, L-013). */
export const INCIDENT_DONE =
  "読むだけの通信でも、遅れや止まりは、制御盤・中央監視・現場ネットの全体に広がります。どこまで広がるか（影響範囲）を、つなぐ前に管理者と確かめます。";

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
    "場面のカードが次の順に1枚ずつ出ます。まず「原因は？」、次に「止め方は？」を、3つの中から選びます。違うときは「選び直しましょう。」と返り、同じカードで選び直します。",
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
