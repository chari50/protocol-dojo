import { AGG_KINDS, type AggKind, aggOf, lastOf, meanTimesHours, sumOf } from "../../../engine";

/**
 * Unit 7-5: the same span summed up as a mean, a highest value and last − first, for a state
 * read at an instant (AHU-1's return-air temperature, PM-9's active power in kW) and for a value
 * that keeps counting up (PM-9's energy in kWh, 4-8). The 予想 asks what a summary table that
 * takes the mean of every point shows for PM-9's kWh; 触る fills a table of three points × three
 * ways on another day. Every number comes from src/engine/aggkind.ts.
 *
 * Devices: AHU-1 (BACnet 1201, 還気温度 AHU-1.RA-T, 1-7・3-5・4-7) and PM-9 (the meter of 5-5 at
 * 192.0.2.39: 有効電力 in 4-7, 電力量 in 4-8). Their names are on the screen only (L-091).
 *
 * Product facts (facility-point-gateway): it sends each value read and computes no mean, highest
 * value or difference (json_v1.py, mapping.py); a point with a deadband is sent only when it moved
 * (deadband.py). Kept to the product card and the mentor note.
 */

// ---------------------------------------------------------------- 予想

export interface AggVariant {
  id: string;
  holdout?: boolean;
  /** PM-9's energy (kWh) read at 9:00, 10:00, …, 13:00. */
  reads: readonly number[];
}

export const AGG_VARIANTS: readonly AggVariant[] = [
  { id: "7-5-a", reads: [2340, 2365, 2410, 2428, 2457] },
  { id: "7-5-b", reads: [8120, 8155, 8170, 8226, 8254] },
  { id: "7-5-h", holdout: true, reads: [530, 562, 611, 640, 662] },
];

export const READ_TIMES = ["9:00", "10:00", "11:00", "12:00", "13:00"] as const;

const kwh = (n: number) => `${String(n)} kWh`;

export function predictNumbers(v: AggVariant): { right: number; w1: number; w2: number; sum: number } {
  return {
    right: aggOf(v.reads, "mean"),
    w1: aggOf(v.reads, "span"),
    w2: lastOf(v.reads),
    sum: sumOf(v.reads),
  };
}

export function aggVars(v: AggVariant): Record<string, string> {
  const n = predictNumbers(v);
  const first = v.reads[0] as number;
  const last = v.reads.at(-1) as number;
  return {
    right: String(n.right),
    w1: String(n.w1),
    w2: String(n.w2),
    answer: `${kwh(n.right)} です。5回の値の合計 ${n.sum} を 5 で割った数で、PM-9 のメーターに出ていた値を5回分ならした、4時間の中ほどの値です。最後に読んだ値（${n.w2}）は 13:00 のメーターの数で、平均ではありません。この4時間に使った量は ${last} − ${first} = ${kwh(n.w1)} で、平均の欄からは分かりません。次の画面で、点ごとにまとめ方を比べましょう。`,
  };
}

export function predictFacts(v: AggVariant): string[] {
  return [
    "読む点: 電力量計 PM-9 の電力量（kWh）。使うほど増えていく数で、この4時間に一周も再起動もない",
    `読んだ値（1時間ごとに5回）: ${v.reads.map((r, i) => `${READ_TIMES[i]} ${r}`).join("・")}`,
    "日報の表の作り: どの点も「読んだ値の合計 ÷ 読んだ回数」（平均）を出す",
  ];
}

// ---------------------------------------------------------------- 触る

export type PointKey = "ra" | "kw" | "kwh";
export const POINTS: readonly PointKey[] = ["ra", "kw", "kwh"];
export const POINT_LABEL: Record<PointKey, string> = { ra: "還気温度", kw: "有効電力", kwh: "電力量" };
export const POINT_UNIT: Record<PointKey, string> = { ra: "℃", kw: "kW", kwh: "kWh" };
export const POINT_NAME: Record<PointKey, string> = {
  ra: "AHU-1 の還気温度（℃）",
  kw: "PM-9 の有効電力（kW）",
  kwh: "PM-9 の電力量（kWh）",
};
export const KIND_LABEL: Record<AggKind, string> = { mean: "平均", max: "最大", span: "最後 − 最初" };

/** The touch day's readings, 10:00 to 16:00 every hour (both ends read). */
export const TOUCH_TIMES = ["10", "11", "12", "13", "14", "15", "16"] as const;
export const TOUCH_READS: Record<PointKey, readonly number[]> = {
  ra: [23.8, 24.3, 25.1, 25.6, 25.2, 24.6, 24.0],
  kw: [32, 41, 48, 45, 52, 38, 30],
  kwh: [5210, 5246, 5290, 5338, 5385, 5430, 5464],
};

/** Hours between the first and the last touch reading. */
export const TOUCH_HOURS = TOUCH_TIMES.length - 1;
/** The touch day's mean power × 6 h (about 245 kWh) and the energy used, last − first (254 kWh). */
export const TOUCH_ESTIMATE_KWH = meanTimesHours(TOUCH_READS.kw, TOUCH_HOURS);
export const TOUCH_USED_KWH = aggOf(TOUCH_READS.kwh, "span");

const plain = (n: number) => (n < 0 ? `−${String(-n)}` : String(n));
const signed = (n: number) => (n < 0 ? `−${String(-n)}` : `+${String(n)}`);

/** A cell of the table as the screen shows it. */
export function cellText(p: PointKey, k: AggKind): string {
  const v = aggOf(TOUCH_READS[p], k);
  return `${k === "span" ? signed(v) : plain(v)} ${POINT_UNIT[p]}`;
}

/** What one way of summing up says about one point (shown after it is computed). */
export function cellNote(p: PointKey, k: AggKind): string {
  const c = cellText(p, k);
  const notes: Record<PointKey, Record<AggKind, string>> = {
    ra: {
      mean: `平均 ${c}。この6時間の還気温度を1つの数で表すなら、この数です。`,
      max: `最大 ${c}。いちばん暑かった回の温度です。`,
      span: `最後 − 最初は ${c}。始まりと終わりの温度の違いで、途中で上がって下がったことは入りません。`,
    },
    kw: {
      mean: `平均 ${c}。読んだときの電力の平均です。時間を掛けると、使った電力量の目安になります（4-7）。この6時間なら約 ${kwh(TOUCH_ESTIMATE_KWH)} で、電力量の差 ${kwh(TOUCH_USED_KWH)} と少しずれます。両端を含む7回を同じ重さで平均したので、低かった両端（10時と16時）の値が重く入るからです。目安なので、少しのずれは出ます。`,
      max: `最大 ${c}。読んだ回のうち、電力がいちばん高かった回の値です。読んだ回と回の間の山や、30分ごとの平均（デマンド）の最大は入りません。`,
      span: `最後 − 最初は ${c}。始まりと終わりの電力の違いで、使った量ではありません。`,
    },
    kwh: {
      mean: `平均 ${c}。メーターの数の平均で、使った量ではありません。`,
      max: `最大 ${c}。使うほど増える数なので、最後に読んだ回の数と同じです。`,
      span: `最後 − 最初は ${c}。この6時間に使った電力量です（4-8 で見た差）。`,
    },
  };
  return notes[p][k];
}

export interface AggSim {
  point: PointKey;
  /** Cells computed so far, "ra:mean" etc. */
  cells: Set<string>;
  last: { p: PointKey; k: AggKind } | null;
  tasks: Record<PointKey, boolean>;
  done: boolean;
}

export const cellKey = (p: PointKey, k: AggKind) => `${p}:${k}`;

export function aggSim(actions: readonly Record<string, unknown>[]): AggSim {
  let point: PointKey = "ra";
  const cells = new Set<string>();
  let last: AggSim["last"] = null;
  for (const a of actions) {
    if (a.action === "point" && POINTS.includes(a.to as PointKey)) point = a.to as PointKey;
    else if (
      a.action === "agg" &&
      POINTS.includes(a.point as PointKey) &&
      AGG_KINDS.includes(a.kind as AggKind)
    ) {
      const p = a.point as PointKey;
      const k = a.kind as AggKind;
      cells.add(cellKey(p, k));
      last = { p, k };
    }
  }
  const tasks = {} as Record<PointKey, boolean>;
  for (const p of POINTS) tasks[p] = AGG_KINDS.every((k) => cells.has(cellKey(p, k)));
  return { point, cells, last, tasks, done: POINTS.every((p) => tasks[p]) };
}

export const TASKS: readonly { key: PointKey; label: string; doneText: string }[] = [
  {
    key: "ra",
    label: "還気温度の平均・最大・差を出す",
    doneText: "平均と最大は、この6時間の温度を表しました。",
  },
  {
    key: "kw",
    label: "有効電力の平均・最大・差を出す",
    doneText: "最後 − 最初は、使った量ではありませんでした。",
  },
  {
    key: "kwh",
    label: "電力量の平均・最大・差を出す",
    doneText: "使った量になったのは、最後 − 最初だけでした。",
  },
];

export const AGG_WORDS: readonly [string, string][] = [
  ["平均", "読んだ値の合計 ÷ 読んだ回数です。"],
  ["最大", "読んだ値のうち、いちばん大きい値です。"],
  ["最後 − 最初", "最後に読んだ値から、最初に読んだ値を引いた数です。"],
  [
    "3つの点",
    "AHU-1 の還気温度と PM-9 の有効電力は、読んだときの状態を表す値です。PM-9 の電力量は、使うほど増えていく数です（4-8。この6時間に一周も再起動もありません）。",
  ],
];

export const AGG_DONE = "同じ6時間の値でも、点の種類によって、意味のある数（平均・最大・差）が違いました。";

export const TOUCH_SCENE =
  "問いとは別の日の場面です。10:00 から 16:00 まで、1時間ごとに読んだ7回の値（両端を含む）から、点ごとに平均・最大・差を出します。";

// ---------------------------------------------------------------- figures

export const CHECK_FACTS: readonly string[] = [
  "読む点: PM-9 の電力量・有効電力、AHU-1 の還気温度（1時間ごと）",
  "DB に入れるもの: 読んだ値と、電力量の前の回との差",
  "差を入れる行: その1時間の始まりの時刻の行（0:00〜1:00 の差は 0:00 の行）",
];

export function aggSheetStage(v: AggVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return ["画面の図（問いの上に出ます）: 読む点", "", ...predictFacts(v).map((f) => `- ${f}`)].join("\n");
  return ["画面の図（確認の上に出ます）: 質問の点", "", ...CHECK_FACTS.map((f) => `- ${f}`)].join("\n");
}

export function readsLine(p: PointKey): string {
  return TOUCH_READS[p]
    .map((r, i) => `${TOUCH_TIMES[i]}時 ${p === "ra" ? r.toFixed(1) : plain(r)}`)
    .join("・");
}

export function aggSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...AGG_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面の図: ${TOUCH_SCENE}`,
    ...POINTS.map((p) => `- ${POINT_NAME[p]}: ${readsLine(p)}`),
    "表は、行が3つの点、列が3つの出す数（平均・最大・最後 − 最初）で、出したところだけ数が入る。",
    "",
    `操作: 見る点のボタン（${POINTS.map((p) => POINT_LABEL[p]).join("・")}）と、出す数のボタン（${AGG_KINDS.map((k) => KIND_LABEL[k]).join("・")}）。`,
    "",
    `ためすこと（${TASKS.length}つ）:`,
    "",
    ...TASKS.map((t, i) => `${i + 1}. ${t.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...POINTS.flatMap((p) =>
      AGG_KINDS.map((k) => `- ${POINT_LABEL[p]}・${KIND_LABEL[k]}: 「${cellNote(p, k)}」`),
    ),
    ...TASKS.map((t) => `- ${t.label}: 「${t.doneText}」`),
    `- 全部終えると: 「${AGG_DONE}」`,
  ].join("\n");
}
