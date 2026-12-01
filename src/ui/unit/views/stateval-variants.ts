import { bitAsBool, type StateTable, stateNumbers, stateText } from "../../../engine";

/**
 * Unit 4-3 「状態の値」: run/stop, alarms and modes arrive as numbers. One point at a time,
 * the learner turns the number into words with the device document's table (対応表). The
 * same 1 or 2 means different things on different devices. What the gateway sends for the
 * point (a bool for a Modbus bit, the number for a mode) and every word come from
 * src/engine/states.ts; only the tables are written here.
 *
 * Device names keep the assignments of 3-2 (L-035): AHU-1 coil 1 ファンの運転指令,
 * discrete input 3 ファンの運転状態; P-1 discrete input 4 ポンプの故障; R-1 discrete input 1
 * 運転状態. AHU-7 (its fan overload) appears only in the 予想 and the 確認, so the 触る deck teaches
 * the pattern on another device (DP-1).
 */

export type StateHow = "coil" | "discrete_input" | "multistate";

export const HOW_LABEL: Record<StateHow, string> = {
  coil: "Modbus のコイル",
  discrete_input: "Modbus の入力ビット",
  multistate: "BACnet の多状態値",
};

export interface StateCard {
  key: string;
  device: string;
  name: string;
  how: StateHow;
  /** The coil / discrete input number (Modbus only). */
  number?: number;
  value: number;
  table: StateTable;
}

const OFF_ON: StateTable = { 0: "停止", 1: "運転" };
/** A run command says what was asked, not whether the fan turns (that is the run state). */
const CMD: StateTable = { 0: "停止指令", 1: "運転指令" };

export const STATE_CARDS: readonly StateCard[] = [
  {
    key: "ahu1-cmd",
    device: "空調機 AHU-1",
    name: "ファンの運転指令",
    how: "coil",
    number: 1,
    value: 1,
    table: CMD,
  },
  {
    key: "dp1-full",
    device: "排水ポンプ DP-1",
    name: "満水の警報",
    how: "discrete_input",
    number: 5,
    value: 1,
    table: { 0: "満水", 1: "正常" },
  },
  {
    key: "ahu6-mode",
    device: "空調機 AHU-6",
    name: "運転モード",
    how: "multistate",
    value: 2,
    table: { 1: "冷房", 2: "暖房", 3: "送風" },
  },
  {
    key: "pac2-mode",
    device: "パッケージエアコン PAC-2",
    name: "運転モード",
    how: "multistate",
    value: 2,
    table: { 1: "送風", 2: "冷房", 3: "暖房", 4: "除湿" },
  },
  {
    key: "p1-fault",
    device: "ポンプの制御盤 P-1",
    name: "ポンプの故障",
    how: "discrete_input",
    number: 4,
    value: 0,
    table: { 0: "なし", 1: "あり" },
  },
];

/** The 予想's points (not in the deck of 触る, so the 予想 does not answer a card). */
export const ASK_CARDS: readonly StateCard[] = [
  {
    key: "ahu1-run",
    device: "空調機 AHU-1",
    name: "ファンの運転状態",
    how: "discrete_input",
    number: 3,
    value: 1,
    table: OFF_ON,
  },
  {
    key: "ahu7-ol",
    device: "空調機 AHU-7",
    name: "ファンの過負荷",
    how: "discrete_input",
    number: 2,
    value: 1,
    table: { 0: "過負荷", 1: "正常" },
  },
  {
    key: "r1-run",
    device: "冷凍機 R-1",
    name: "運転状態",
    how: "discrete_input",
    number: 1,
    value: 0,
    table: OFF_ON,
  },
];

export interface StateVariant {
  id: string;
  holdout?: boolean;
  /** The 予想's point, and the state the question asks about (「はい」 when the point is in it). */
  ask: string;
  askState: string;
  question: string;
}

export const STATE_VARIANTS: readonly StateVariant[] = [
  { id: "4-3-a", ask: "ahu1-run", askState: "運転", question: "ファンは動いている" },
  { id: "4-3-b", ask: "ahu7-ol", askState: "過負荷", question: "過負荷の警報が出ている" },
  { id: "4-3-h", holdout: true, ask: "r1-run", askState: "運転", question: "冷凍機は動いている" },
];

export const askCard = (v: StateVariant): StateCard => {
  const c = ASK_CARDS.find((x) => x.key === v.ask);
  if (!c) throw new Error(`4-3: no point ${v.ask}`);
  return c;
};

/** A card's state in words (from the table). */
export const meaning = (c: StateCard): string => {
  const t = stateText(c.table, c.value);
  if (t === null) throw new Error(`4-3: ${c.key} has no state for ${c.value}`);
  return t;
};

/** 「コイル 1番」「入力ビット 3番」「BACnet の多状態値」 */
export const whereText = (c: StateCard): string =>
  c.how === "multistate"
    ? HOW_LABEL.multistate
    : `${c.how === "coil" ? "コイル" : "入力ビット"} ${c.number}番`;

/** The table as the screen writes it: 「0 停止・1 運転」. */
export const tableText = (t: StateTable): string =>
  stateNumbers(t)
    .map((n) => `${n} ${stateText(t, n)}`)
    .join("・");

/** What facility-point-gateway puts in `value`: true / false for a Modbus bit, the number for a mode. */
export const sentValue = (c: StateCard): boolean | number =>
  c.how === "multistate" ? c.value : bitAsBool(c.value);

export function stateVars(v: StateVariant): Record<string, string> {
  const c = askCard(v);
  const m = meaning(c);
  const yes = m === v.askState;
  return {
    device: c.device,
    point: c.name,
    where: whereText(c),
    value: String(c.value),
    table: tableText(c.table),
    ask: v.question,
    right: yes ? "はい" : "いいえ",
    wrong: yes ? "いいえ" : "はい",
    answer: `${yes ? "はい" : "いいえ"}。この機器の対応表では、${c.value} は「${m}」です。`,
    count: String(STATE_CARDS.length),
  };
}

export interface StateProgress {
  done: string[];
  current: StateCard | null;
  last: { card: StateCard; pick: string; right: boolean } | null;
  finished: boolean;
}

/** Cards in order, one at a time; only a pick for the card being asked counts. */
export function stateProgress(actions: readonly Record<string, unknown>[]): StateProgress {
  const done: string[] = [];
  let last: StateProgress["last"] = null;
  const at = () => STATE_CARDS.find((c) => !done.includes(c.key)) ?? null;
  for (const a of actions) {
    const cur = at();
    if (!cur || a.action !== "state" || a.card !== cur.key || typeof a.pick !== "string") continue;
    if (!Object.values(cur.table).includes(a.pick)) continue;
    const right = a.pick === meaning(cur);
    if (right) done.push(cur.key);
    last = { card: cur, pick: a.pick, right };
  }
  const current = at();
  return { done, current, last, finished: current === null };
}

/** The choices of a card: the words of its table, in the table's order. */
export const choicesOf = (c: StateCard): string[] =>
  stateNumbers(c.table).map((n) => stateText(c.table, n) ?? "");

/** What the gateway sends, as the screen writes it: `"value": true`. */
export const sentText = (c: StateCard): string => `"value": ${JSON.stringify(sentValue(c))}`;

/** The line after a pick. */
export function stateFeedback(last: NonNullable<StateProgress["last"]>): string {
  const c = last.card;
  if (!last.right)
    return `対応表で ${c.value} を探しましょう。「${last.pick}」は ${c.value} ではありません。`;
  const extra: Record<string, string> = {
    "ahu1-cmd":
      "この機器では、オンの 1 が運転の指令です。実際に回っているかは、運転状態（入力ビット 3番）で確かめます。",
    "dp1-full":
      "この機器では、オンの 1 が正常で、満水や断線のときに 0 になります。送る true は『正常』で、警報ではありません。",
    "ahu6-mode": "モードのように3つ以上の状態がある点は、1・2・3 のような数で来ます。",
    "pac2-mode": "AHU-6 と PAC-2 の多状態値は、同じ 2 でも暖房と冷房です。",
    "p1-fault": "0 はオフで、この機器では故障なしです。",
  };
  return `そうです。${c.value} は「${meaning(c)}」。${extra[c.key] ?? ""}ゲートウェイが送るのは ${sentText(c)} です。`;
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const STATE_WORDS: readonly [string, string][] = [
  [
    "コイル・入力ビット",
    "3-2 で見た、1ビットの値の表です（Modbus のコイルは、空調機のコイルとは別のものです）。Modbus の規格では、1 がオン、0 がオフです。",
  ],
  ["対応表", "機器の資料にある、数と状態の組です。この表で、数を文字に直します。"],
  ["BACnet のモードの値", "BACnet の機器が、運転モードなどを 1・2・3 のような数で返す値です。"],
];

/** Shown when every card is done. */
export const STATE_DONE =
  "数の意味は、機器ごとの対応表で決まります。この道場が手本にしている製品 facility-point-gateway は、Modbus のコイル・入力ビットを true／false で、BACnet の多状態値を数のまま送ります。文字に直す対応表は、受け取る側で持ちます。";

/** The 確認 stage: the three points of the question, with their tables. */
export const CHECK_KEYS = ["ahu1-cmd", "ahu7-ol", "ahu6-mode"] as const;
export const checkCards = (): StateCard[] =>
  CHECK_KEYS.map((k) => {
    const c = [...STATE_CARDS, ...ASK_CARDS].find((x) => x.key === k);
    if (!c) throw new Error(`4-3: no card ${k}`);
    return c;
  });

/** The 触る screen as text for `npm run sheet`. */
export function stateSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...STATE_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    "場面: 点が1つずつ出ます。機器・点の名前・読み方と、返ってきた数、資料の対応表が並びます。対応表の言葉のボタンから、その数の意味を選びます。違うときは「対応表で〜を探しましょう。」と返り、同じ点で選び直します。",
    "",
    ...STATE_CARDS.map(
      (c, i) =>
        `${i + 1}. ${c.device} の${c.name}（${whereText(c)}）。返ってきた数: ${c.value}。対応表: ${tableText(c.table)}`,
    ),
    "",
    "選んだあとに出る文（正しく選ぶと出ます。上から順に解き、先に読まないでください）:",
    "",
    ...STATE_CARDS.map(
      (c, i) => `${i + 1}. 「${stateFeedback({ card: c, pick: meaning(c), right: true })}」`,
    ),
    "",
    `全部終えると: 「${STATE_DONE}」`,
  ].join("\n");
}

/** The 予想 / 確認 stage figures as text (L-053). */
export function stateSheetStage(v: StateVariant, step: "predict" | "check"): string {
  if (step === "predict") {
    const c = askCard(v);
    return [
      "画面の図（問いの上に出ます）:",
      "",
      `- ${c.device} の${c.name}（${whereText(c)}）: 返ってきた数 ${c.value}`,
      `- 機器の資料の対応表: ${tableText(c.table)}`,
    ].join("\n");
  }
  return [
    "画面の図（確認の上に出ます）: 3つの点の対応表",
    "",
    ...checkCards().map((c) => `- ${c.device} の${c.name}（${whereText(c)}）: ${tableText(c.table)}`),
  ].join("\n");
}
