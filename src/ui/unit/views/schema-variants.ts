import {
  BUMPS,
  type Bump,
  bumpVersion,
  misreadValue,
  type Outcome,
  receive,
  type SchemaChange,
} from "../../../engine";

/**
 * Unit 6-5 「送る形を変えるとき」: change the sent item and its schema_version, and watch what a
 * receiver built for the old major does with it (src/engine/schema.ts, facility-point-gateway's
 * json_v1.py and ADR 0012). The 予想 uses PM-9's 有効電力 (kW, as 4-7); the 触る uses AHU-1's
 * 還気温度 (AHU-1.RA-T, 23.5 degC, as 1-8) and the product's own history (maintenance added in
 * 0.9, 1.0 → 1.1). The 確認 is a rename (tag_name → tag), which 触る never shows (L-117).
 */

/** ×10: the integer before the scale is applied (1-4: 23.5 is carried as 235). */
export const FACTOR = 10;

export const OUTCOME_TEXT: Readonly<Record<Exclude<Outcome, "missing">, string>> = {
  read: "今までどおりの値が出る",
  misread: "違う大きさの値が出る",
  held: "グラフに出ず、保留の箱に入る",
};
const ORDER: readonly Exclude<Outcome, "missing">[] = ["read", "misread", "held"];

// ---------------------------------------------------------------- 予想

export interface SchemaVariant {
  id: string;
  holdout?: boolean;
  change: Extract<SchemaChange, "add" | "meaning">;
  /** schema_version after the update (the receiver was built for 1.1). */
  version: string;
}

export const PREDICT_FROM = "1.1";
export const PM9_KW = 12.5;

export const SCHEMA_VARIANTS: readonly SchemaVariant[] = [
  { id: "6-5-a", change: "add", version: bumpVersion(PREDICT_FROM, "minor") },
  { id: "6-5-b", change: "meaning", version: bumpVersion(PREDICT_FROM, "major") },
  { id: "6-5-h", holdout: true, change: "meaning", version: bumpVersion(PREDICT_FROM, "minor") },
];

const CHANGE_LINE: Readonly<Record<SchemaVariant["change"], string>> = {
  add: "PM-9 の有効電力の1件に、unit_code（unit とは別に、単位を決まった一覧の記号で書く項目。unit は残す）を足した。value はそのまま",
  meaning: `PM-9 の有効電力の value を、${FACTOR}倍した整数で送るようにした（12.5 kW なら倍率 ×0.1 を掛ける前の 125）。項目の名前は value のまま`,
};

export function predictOutcome(v: SchemaVariant): Exclude<Outcome, "missing"> {
  const o = receive(1, v.version, v.change);
  if (o === "missing") throw new Error("6-5 の予想に名前の変更はありません");
  return o;
}

export function schemaVars(v: SchemaVariant): Record<string, string> {
  const right = predictOutcome(v);
  const [w1, w2] = ORDER.filter((o) => o !== right) as [
    Exclude<Outcome, "missing">,
    Exclude<Outcome, "missing">,
  ];
  const major = v.version.split(".")[0];
  const why =
    right === "read"
      ? `受け手は、知らない unit_code を読まずに飛ばし、value を今までどおり描きます。左の数は ${major} のままなので、保留の箱へは移さずに読みます。`
      : right === "held"
        ? `schema_version の左の数が ${major} になったので、受け手は読まずに保留の箱へ移します。value を読み違えることはありませんが、受け手を直すまで、この点の値はグラフから途切れます。`
        : `左の数が ${major} のままなので、受け手は value を今までどおり kW の数として読み、${PM9_KW} kW のはずの値を ${misreadValue(PM9_KW, FACTOR)} と描きます。`;
  return {
    version: v.version,
    right: OUTCOME_TEXT[right],
    w1: OUTCOME_TEXT[w1],
    w2: OUTCOME_TEXT[w2],
    answer: `「${OUTCOME_TEXT[right]}」です。${why}次の画面で、変えることと版の番号を組み合わせて、受け手の動きを見ましょう。`,
  };
}

export const RECEIVER_RULE =
  "受け手の決まり: 知らない項目は読まずに飛ばす。schema_version の左の数が 1 でない1件は、読まずに保留の箱へ移す";

export function predictLines(v: SchemaVariant): string[] {
  return [
    `受け手: schema_version の左の数が 1 の形（1.x）を読むアプリ。クラウドにあり、1件の value を、kW の目盛りのグラフに描く`,
    RECEIVER_RULE,
    `ゲートウェイの更新で変えたこと: ${CHANGE_LINE[v.change]}`,
    `更新のあとの schema_version: ${v.version}（前は ${PREDICT_FROM}）`,
  ];
}

// ---------------------------------------------------------------- 触る

export const TOUCH_FROM = "1.0";
export const TOUCH_VALUE = 23.5;
export const TOUCH_TAG = "AHU-1.RA-T";

export const TOUCH_CHANGES = ["add", "meaning"] as const;
export type TouchChange = (typeof TOUCH_CHANGES)[number];

export const CHANGE_LABEL: Readonly<Record<TouchChange, string>> = {
  add: "maintenance を足す",
  meaning: `value を ${FACTOR}倍した整数にする`,
};

export const BUMP_LABEL = (b: Bump): string =>
  b === "keep" ? `${TOUCH_FROM} のまま` : `${bumpVersion(TOUCH_FROM, b)} にする`;

export const TASKS = [
  { id: "add-minor", change: "add", bump: "minor" },
  { id: "meaning-minor", change: "meaning", bump: "minor" },
  { id: "meaning-major", change: "meaning", bump: "major" },
] as const satisfies readonly { id: string; change: TouchChange; bump: Bump }[];
export type TaskId = (typeof TASKS)[number]["id"];

export const taskTitle = (t: (typeof TASKS)[number]) =>
  `${CHANGE_LABEL[t.change]}・版を${BUMP_LABEL(t.bump)}`;

export interface SchemaTouch {
  change: TouchChange;
  bump: Bump;
  done: TaskId[];
  all: boolean;
}

export function schemaTouch(actions: readonly Record<string, unknown>[]): SchemaTouch {
  let change: TouchChange = "add";
  let bump: Bump = "keep";
  const done: TaskId[] = [];
  for (const a of actions) {
    if (a.action === "change" && (TOUCH_CHANGES as readonly unknown[]).includes(a.change))
      change = a.change as TouchChange;
    else if (a.action === "bump" && (BUMPS as readonly unknown[]).includes(a.bump)) bump = a.bump as Bump;
    else continue;
    const t = TASKS.find((k) => k.change === change && k.bump === bump);
    if (t && !done.includes(t.id)) done.push(t.id);
  }
  return { change, bump, done, all: done.length === TASKS.length };
}

/** The item sent, one field a line (項目は一部). */
export function touchItem(change: TouchChange, bump: Bump): string {
  const value = change === "meaning" ? misreadValue(TOUCH_VALUE, FACTOR) : TOUCH_VALUE;
  const item: Record<string, unknown> = {
    schema_version: bumpVersion(TOUCH_FROM, bump),
    tag_name: TOUCH_TAG,
    value,
    unit: "degC",
  };
  if (change === "add") item.maintenance = true;
  return `[{\n${Object.entries(item)
    .map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`)
    .join(",\n")}\n}]`;
}
export const ITEM_CAPTION = "ゲートウェイが送る1件（json_v1 の形。項目は一部）";

/** What the receiver built for 1.0 does with the item (engine outcome). */
export function receiverNote(change: TouchChange, bump: Bump): string {
  const version = bumpVersion(TOUCH_FROM, bump);
  const o = receive(1, version, change);
  const head = "受け手（1.x を読むアプリ）: ";
  if (o === "held")
    return `${head}schema_version の左の数が ${version.split(".")[0]} なので、読まずに保留の箱へ移しました。グラフにこの1件は出ません。`;
  if (o === "misread")
    return `${head}value を今までどおり ℃ の値と読み、${misreadValue(TOUCH_VALUE, FACTOR)} ℃ をグラフに描きました。左の数は 1 で、unit も degC のままなので、1件を見ても形が変わったことに気づけません。`;
  const keep = bump === "keep" ? "この形でも読めますが、決まりでは、項目を足したら右の数を上げます。" : "";
  return `${head}知らない maintenance は読まずに飛ばし、value の ${TOUCH_VALUE} ℃ を今までどおり描きました。${keep}`;
}

/** 「ことば」 of 触る. */
export const SCHEMA_WORDS: readonly [string, string][] = [
  [
    "schema_version",
    "送る1件ごとに入る、形の版の番号です。「1.0」のように、左の数と右の数を点でつなぎます。",
  ],
  [
    "受け手",
    `クラウドで1件を読み、グラフに描く、schema_version の左の数が 1 の形（1.x）を読むアプリです。知らない項目は読まずに飛ばし、schema_version の左の数が 1 でない1件は、読まずに保留の箱へ移します。`,
  ],
  [
    "maintenance",
    "点検の時間に読んだ1件にだけ付く印（true）です。ここでは、点検の時間に読んだ1件を例にします。",
  ],
  [
    `${FACTOR}倍した整数`,
    `1-4 の倍率 ×0.1 を掛ける前の整数です。${TOUCH_VALUE} ℃ なら ${misreadValue(TOUCH_VALUE, FACTOR)} と送り、この形に合わせた受け手が ×0.1 して戻します。`,
  ],
];

export const SCHEMA_PREMISE = `問いとは別の点の場面です。ゲートウェイが AHU-1 の還気温度（${TOUCH_VALUE} ℃）を送ります。いまの形は schema_version ${TOUCH_FROM} で、受け手は schema_version の左の数が 1 の形（1.x）を読むアプリです。上のボタンで、ゲートウェイの更新で変えることと、版の番号を選びます。`;

export const SCHEMA_DONE = `${TASKS.length}つをためしました。value の意味を変えたのに左の数が 1 のままだと、受け手は気づかずに ${misreadValue(TOUCH_VALUE, FACTOR)} ℃ と描きました。意味を変えるときは左の数を上げれば、受け手は読み違えずに保留の箱へ移せます。右の数は、受け手が新しい項目を使い始めてよいかを見分けるために上げます。`;

export const SCHEMA_PRODUCT =
  "製品の例: facility-point-gateway の送る1件には、schema_version が入っています。製品の版 0.7 で schema_version 1.0 を入れました。開発中の次の版 0.9 では、maintenance と tags を足すので、右の数を上げて schema_version 1.1 にします（ECHONET Lite の値だけは schema_version 1.2 ですが、これは例外として決めた版です）。項目を足す変更は右の数を上げ、項目の名前を変える・外す・型や意味を変えるなど、受け手が読めなくなる変更は左の数を上げ、リリースノートに書く、と決めています（ADR 0012）。受け手には、知らない項目を無視し、左の数で読み分けるよう求めています。";

// ---------------------------------------------------------------- 確認

export const CHECK_LINES: readonly string[] = [
  `いまの形: schema_version ${PREDICT_FROM}。"tag_name": "AHU-1.RA-T" で点を指す`,
  `変えたい形: "tag": "AHU-1.RA-T"（中身はそのまま、項目の名前だけ短くする）`,
  "受け手: schema_version の左の数が 1 の形（1.x）を読むアプリ。tag_name で点を決める。改修は来月",
];

// ---------------------------------------------------------------- sheet

export function schemaSheetStage(v: SchemaVariant, step: "predict" | "check"): string {
  const lines = step === "predict" ? predictLines(v) : CHECK_LINES;
  return [
    `画面の図（${step === "predict" ? "問い" : "確認"}の上に出ます）:`,
    "",
    ...lines.map((l) => `- ${l}`),
  ].join("\n");
}

export function schemaSheetTouch(): string {
  const combos = TOUCH_CHANGES.flatMap((c) => BUMPS.map((b) => [c, b] as const));
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...SCHEMA_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${SCHEMA_PREMISE}`,
    "",
    `ボタン: 変えること ${TOUCH_CHANGES.map((c) => `「${CHANGE_LABEL[c]}」`).join("・")}、版 ${BUMPS.map((b) => `「${BUMP_LABEL(b)}」`).join("・")}。押すと、送る1件の JSON と、受け手の動きの文が変わります。`,
    "",
    `はじめの表示（${CHANGE_LABEL.add}・${BUMP_LABEL("keep")}）の JSON: ${touchItem("add", "keep").replace(/\n\s*/g, " ")}`,
    "",
    "ためすこと:",
    ...TASKS.map((t, i) => `${i + 1}. ${taskTitle(t)}`),
    "",
    "ためしたあとに出る文（その組を選ぶまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...combos.map(
      ([c, b]) =>
        `- 「${CHANGE_LABEL[c]}」「${BUMP_LABEL(b)}」: JSON ${touchItem(c, b).replace(/\n\s*/g, " ")}。下に「${receiverNote(c, b)}」`,
    ),
    `- ${TASKS.length}つためすと: 「${SCHEMA_DONE}」`,
  ].join("\n");
}
