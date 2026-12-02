import {
  type FlowResult,
  flowResult,
  type LabeledFlow,
  type LabeledRule,
  PREDICT_FLOWS,
  PREDICT_RULES,
  type PredictRuleId,
  reachCount,
  reaches,
  TOUCH_FLOWS,
  TOUCH_RULES,
} from "../../../engine";

export { TOUCH_FLOWS, TOUCH_RULES };

/**
 * Unit 8-5 「ネットワークの分け方」: the field network, the office network and the internet
 * meet at one firewall. Its rules let a connection through only when a line matches; traffic
 * answering a connection started inside passes without a line; traffic inside one network
 * never crosses it. Every result comes from src/engine/segment.ts.
 *
 * Hosts keep their assignments: UPS-1 (SNMP, 192.0.2.40), PM-9 (Modbus-TCP, 192.0.2.39),
 * AHU-1 (BACnet/IP, 192.0.2.21) on 1-5's 192.0.2.0/24; GW-1 is 1-5's gateway at 192.0.2.10.
 * The office network uses 1-5's 198.51.100.0/25 and the cloud 203.0.113.0/26 (all RFC 5737).
 */

export interface SegmentVariant {
  id: string;
  holdout?: boolean;
  rules: readonly PredictRuleId[];
}

export const SEGMENT_VARIANTS: readonly SegmentVariant[] = [
  { id: "8-5-a", rules: ["out443"] },
  { id: "8-5-b", rules: ["out443", "officeField"] },
  { id: "8-5-h", holdout: true, rules: ["net22"] },
];

const rulesOf = (v: SegmentVariant): LabeledRule[] => v.rules.map((k) => PREDICT_RULES[k]);

export const predictCount = (v: SegmentVariant) => reachCount(rulesOf(v), PREDICT_FLOWS);

const WHY: Record<FlowResult, string> = {
  "same-net": "同じネットの中",
  rule: "規則の行に当たる",
  reply: "イへの返事",
  denied: "",
};

export function segmentVars(v: SegmentVariant): Record<string, string> {
  const n = predictCount(v);
  const rules = rulesOf(v);
  const results = PREDICT_FLOWS.map((f) => [f, flowResult(f, rules, PREDICT_FLOWS)] as const);
  const got = results.filter(([, r]) => reaches(r)).map(([f, r]) => `${f.id}（${WHY[r]}）`);
  const stopped = results.filter(([f, r]) => !reaches(r) && f.replyTo === undefined).map(([f]) => f.id);
  const replyNote = results.some(([f, r]) => f.id === "ウ" && r === "reply")
    ? "ウは規則に書いていませんが、GW-1 から始めたイへの返事なので届きます。"
    : "ウは、もとのイが止まるので、返事が来ない側に入ります。";
  return {
    rules: rules.map((r) => r.label).join("／"),
    right: String(n),
    w1: String(n - 1),
    w2: String(n + 1),
    answer: `${n}つです。届くのは ${got.join("・")} です。${stopped.join("・")} は、どの行にも当たらないので止まります。${replyNote}次の画面で、規則を1行ずつ足して、届く通信を見ましょう。`,
  };
}

const flowLine = (fs: readonly LabeledFlow[]) => fs.map((f) => `${f.id} ${f.label}`).join("　");

export function predictLines(v: SegmentVariant): string[] {
  return [
    "設備のネット: GW-1・UPS-1／事務のネット: 事務のパソコン／インターネット: クラウドの API・外のだれか",
    `ネットとネットの境目の規則: ${rulesOf(v)
      .map((r) => r.short)
      .join(
        "／",
      )} を通す。ほかは止める。通した通信への返事は、規則に書かなくても通す。同じネットの中は境目を通らない`,
    flowLine(PREDICT_FLOWS.slice(0, 3)),
    flowLine(PREDICT_FLOWS.slice(3)),
  ];
}

// ---------------------------------------------------------------- 触る

export const RESULT_TEXT: Record<FlowResult, string> = {
  "same-net": "届く（境目を通らない）",
  rule: "届く（行に当たる）",
  reply: "届く（返事）",
  denied: "止まる",
};

const INBOUND = ["net22", "office502"];

export const TASKS = [
  { id: "send", title: "GW-1 がクラウドの API へ送れるようにする" },
  { id: "maint", title: "事務のパソコンから GW-1 を保守できるようにする" },
  {
    id: "inbound",
    title: "保守の行のほかに、設備のネットの外（インターネットか事務のネット）から入る行を、1つ足してみる",
  },
  { id: "tidy", title: "送ることと保守に要る行だけに戻す" },
] as const;
export type TaskId = (typeof TASKS)[number]["id"];

export interface SegmentTouch {
  on: string[];
  done: TaskId[];
  all: boolean;
}

export const rulesOn = (on: readonly string[]) => TOUCH_RULES.filter((r) => on.includes(r.id));

export const touchResult = (id: string, on: readonly string[]) => {
  const f = TOUCH_FLOWS.find((x) => x.id === id) as LabeledFlow;
  return flowResult(f, rulesOn(on), TOUCH_FLOWS);
};

export function segmentTouch(actions: readonly Record<string, unknown>[]): SegmentTouch {
  const on: string[] = [];
  const done: TaskId[] = [];
  const mark = (t: TaskId) => !done.includes(t) && done.push(t);
  for (const a of actions) {
    if (a.action !== "rule" || typeof a.rule !== "string" || typeof a.on !== "boolean") continue;
    if (!TOUCH_RULES.some((r) => r.id === a.rule)) continue;
    const i = on.indexOf(a.rule);
    if (a.on && i < 0) on.push(a.rule);
    if (!a.on && i >= 0) on.splice(i, 1);
    if (reaches(touchResult("t1", on))) mark("send");
    if (reaches(touchResult("t4", on))) mark("maint");
    if (on.some((r) => INBOUND.includes(r))) mark("inbound");
    if (done.includes("inbound") && isTidy(on)) mark("tidy");
  }
  return { on, done, all: done.length === TASKS.length };
}

const RULE_NOTE: Record<string, string> = {
  out443:
    "GW-1 → API の 443番の行で、GW-1 は値を送れます。API の返事は、GW-1 から始めた通信への返事なので、行を足さなくても GW-1 に届きます。",
  pc22: "送り元を、保守に使う事務のパソコン1台に絞った行です。事務のパソコンから、GW-1 の 22番に入れます。PM-9 には、この行では届きません。",
  net22:
    "インターネットのだれでも、GW-1 の 22番に届きます。GW-1 に入られると、そこから設備のネットの機器へ要求を送れます。",
  office502:
    "事務のネットのどのパソコンからも、PM-9 の 502番に要求が届きます。行は送り元・宛先・番号を見るだけなので、読む要求も書き込みの要求も同じように通ります。",
};

export const TIDY_NOTE =
  "送ることと保守に要る2行だけです。ほかに外から設備のネットへ入る通信は、どれも止まります。";

const TIDY_IDS = ["out443", "pc22"];
const TIDY_RULES = rulesOn(TIDY_IDS);

/** Only the send and maintenance connections cross the boundary inward/outward. */
export const isTidy = (on: readonly string[]) =>
  reaches(touchResult("t1", on)) &&
  reaches(touchResult("t4", on)) &&
  ["t5", "t6", "t7"].every((id) => !reaches(touchResult(id, on)));

/** The sentence under the list for the rules `on` (engine results only). */
export function segmentNote(on: readonly string[]): string {
  if (on.length === 0)
    return "規則の行がありません。同じネットの中の GW-1 → PM-9 だけが届き、境目をまたぐ通信は止まります。";
  const parts = TOUCH_RULES.filter((r) => on.includes(r.id)).map((r) => RULE_NOTE[r.id]);
  if (!reaches(touchResult("t1", on)))
    parts.push("GW-1 は API へ送れず、読んだ値は GW-1 の中の outbox にたまります。");
  if (isTidy(on)) parts.push(TIDY_NOTE);
  return parts.join("");
}

/** 「ことば」 of 触る. */
export const SEGMENT_WORDS: readonly [string, string][] = [
  ["設備のネット", "192.0.2.0/24。GW-1（.10）・PM-9（.39。電力計。Modbus-TCP の 502番）があります。"],
  ["事務のネット", "198.51.100.0/25。事務のパソコン（198.51.100.20）があります。"],
  [
    "ファイアウォール",
    "3つのネットの境目の機器です（5-5）。規則の行に当たる通信を通し、ほかは止めます。この単元では、アドレスの付け替え（NAT）は考えません。",
  ],
  ["22番", "機械に入って保守するときの受け口（SSH）です。"],
];

export const SEGMENT_PREMISE =
  "問いとは別の場面です。GW-1 は、設備のネットの PM-9 を読み、インターネットのクラウドの API（203.0.113.10 の 443番）へ送ります。上のボタンで規則の行を足したり外したりして、下の7つの通信が届くかを見ましょう。行が1つもないときは、境目をまたぐ通信をすべて止めます。外へ向かう通信も、行がなければ止めます。名前の引き方（DNS）と時刻合わせ（NTP）の行は、この単元では省きます。";

export const SEGMENT_DONE =
  "4つをためしました。行を足すたびに届く通信が増え、返事は行を足さなくても届きました。";

export const SEGMENT_PRODUCT =
  "facility-point-gateway は、値をクラウドへ送るとき、自分から API へ HTTPS でつなぎます。状態の画面（gateway dashboard）と設定を作る画面（gateway config-builder）は、既定では 127.0.0.1（その機械の中だけで使うアドレス）にだけ開くので、既定のままなら、ほかの機械からは開けません。この製品の手引きは、運用する人に、ゲートウェイの機械のファイアウォールで、設備のネットへ向かう通信を使うプロトコルの番号（BACnet/IP の UDP 47808、Modbus-TCP の TCP 502、SNMP の UDP 161、OPC UA の TCP 4840）に、API へは HTTPS の 443番に絞るよう勧めています。時刻合わせ（NTP）は動かしておくようにも書いています。";

// ---------------------------------------------------------------- 確認

export const CHECK_LINES: readonly string[] = [
  "設備のネット: GW-1・AHU-1（BACnet/IP、UDP 47808）／事務のネット: 事務のパソコン",
  "インターネット: クラウドの API（443番）・保守の会社",
  "ファイアウォール: 規則にない通信は止める。通した通信への返事は通す",
];

/**
 * The 確認 scene's proposed line: from one internet address (the maintenance company's office)
 * to AHU-1's 47808. Unit tests check no 予想 or 触る line has this destination and number (L-117).
 */
export const CHECK_RULE = { from: "203.0.113.70", to: "AHU-1", port: 47808 } as const;

// ---------------------------------------------------------------- sheet

export function segmentSheetStage(v: SegmentVariant, step: "predict" | "check"): string {
  const lines = step === "predict" ? predictLines(v) : CHECK_LINES;
  return [
    `画面の図（${step === "predict" ? "問い" : "確認"}の上に出ます）:`,
    "",
    ...lines.map((l) => `- ${l}`),
  ].join("\n");
}

const listText = (on: readonly string[]) =>
  TOUCH_FLOWS.map((f) => `${f.label} → ${RESULT_TEXT[touchResult(f.id, on)]}`).join(" / ");

export function segmentSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...SEGMENT_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${SEGMENT_PREMISE}`,
    "",
    `ボタン: 規則の行 ${TOUCH_RULES.map((r) => `「${r.short}」`).join("・")}（押すたびに、行を足す・外すが切り替わる）。押すと、通信の一覧の「届く・止まる」と、下の文が変わります。`,
    "",
    `行がないときの一覧: ${listText([])}`,
    `その下の文: 「${segmentNote([])}」`,
    "",
    "ためすこと:",
    ...TASKS.map((t, i) => `${i + 1}. ${t.title}`),
    "",
    "選んだあとに出る文（ボタンを押すまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...TOUCH_RULES.map(
      (r) => `- 「${r.short}」の行だけを足すと: ${listText([r.id])}。下に「${segmentNote([r.id])}」`,
    ),
    `- ${TIDY_RULES.map((r) => `「${r.short}」`).join("と")}の2行にすると: ${listText(TIDY_IDS)}。下に「${segmentNote(TIDY_IDS)}」`,
    `- 4つためすと: 「${SEGMENT_DONE}」`,
  ].join("\n");
}
