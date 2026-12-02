import {
  aggregate,
  hhmm,
  highest,
  hourSeenHighest,
  rowsPerYear,
  seenAt,
  type TimedValue,
  TOUCH_INTERVAL_MIN,
  TOUCH_PEAK,
  TOUCH_PLAN,
  tierAt,
  touchDay,
} from "../../../engine";

/**
 * Unit 7-4 「古い値を残す期間と細かさ」: a cloud DB that keeps raw reads 30 days, 1-hour means a
 * year and 1-day means after that; the graph of one day, looked at later and later, is drawn from
 * coarser and coarser values and its short peak sinks. Every value comes from src/engine/retain.ts.
 *
 * Points: AHU-1.RA-T (還気温度) in the 予想 and 触る (7-1・7-2's point), AHU-1.SA-T (給気温度) in the
 * 確認. The 確認 asks which aggregate a requirement needs (L-117・L-172), not what the 触る showed.
 */

export const RAW_DAYS = 30;
export const HOUR_DAYS = 365;

/** 触る: the three ages to look at, days after the day. */
export const AGES = [1, 40, 400] as const;
export type Age = (typeof AGES)[number];

export const AGE_LABEL: Readonly<Record<Age, string>> = {
  1: "翌日に見る",
  40: "40日後に見る",
  400: "400日後に見る",
};

const fmt = (v: number) => v.toFixed(1);

export interface AgeView {
  readings: TimedValue[];
  /** What the graph is drawn from. */
  drawn: string;
  top: TimedValue;
  /** Where the top is, as the graph can tell it. */
  topAt: string;
}

export function ageView(age: Age): AgeView {
  const tier = tierAt(TOUCH_PLAN, age);
  const readings = seenAt(touchDay(), TOUCH_PLAN, age);
  const top = highest(readings);
  if (!tier) throw new Error("no tier");
  if (tier.raw)
    return { readings, top, drawn: `${TOUCH_INTERVAL_MIN}分ごとの生の値`, topAt: hhmm(top.minute) };
  if (tier.windowMin === 60)
    return { readings, top, drawn: "1時間ごとの平均", topAt: `${Math.floor(top.minute / 60)}時台` };
  return { readings, top, drawn: "1日の平均", topAt: "この日" };
}

/** The sentence shown after looking at an age (engine numbers only). */
export function ageNote(age: Age): string {
  const v = ageView(age);
  if (age === 1)
    return `翌日は、${v.drawn} ${v.readings.length}個で描きます。${hhmm(TOUCH_PEAK.minute)} の山 ${fmt(TOUCH_PEAK.value)}℃ が見えます。`;
  if (age === 40)
    return `生の値は${RAW_DAYS}日を過ぎて消え、${v.drawn} ${v.readings.length}個で描きます。いちばん高いのは ${v.topAt}の ${fmt(v.top.value)}℃ になりました。`;
  return `1時間ごとの平均も1年を過ぎて消え、${v.drawn} ${v.readings.length}個で描きます。この日は ${fmt(v.top.value)}℃ の平らな線です。`;
}

export interface RetainTouch {
  seen: Age[];
  current: Age | null;
  all: boolean;
}

const isAge = (x: unknown): x is Age => (AGES as readonly unknown[]).includes(x);

export function retainTouch(actions: readonly Record<string, unknown>[]): RetainTouch {
  const seen: Age[] = [];
  let current: Age | null = null;
  for (const a of actions) {
    if (a.action !== "view" || !isAge(a.age)) continue;
    if (!seen.includes(a.age)) seen.push(a.age);
    current = a.age;
  }
  return { seen, current, all: seen.length === AGES.length };
}

/** 「ことば」 of 触る. */
export const RETAIN_WORDS: readonly [string, string][] = [
  [
    "10分ごとの生の値",
    "ゲートウェイが読んだ瞬間の値だけが残ります。10分より短い変化は、生の値に残らないことがあります（2-1）。",
  ],
  [
    "1時間ごとの平均",
    "生の値から1時間ずつ平均を出し、生の値とは別の系列に入れた値です。13:00〜13:50 に読んだ6個の平均を、13時台の値にします。1時間ごとにまとめる値は、平均のほかに、最大や最小にすることもできます。",
  ],
  [
    "残す期間",
    `DB が値を消さずに持っておく長さです。過ぎた値は消えます。この画面の DB は、生の値を${RAW_DAYS}日、1時間ごとの平均を1年残し、1日の平均は消しません。どの1時間も値が6個なので、1日の平均は、生の値から出しても1時間ごとの平均から出しても同じ値です。`,
  ],
];

export const RETAIN_PREMISE_LEAD = "問いとは別の日です。";
export const RETAIN_PREMISE = `AHU-1 の還気温度を${TOUCH_INTERVAL_MIN}分ごとに読んだ1日を、あとから見ます。この日は ${hhmm(TOUCH_PEAK.minute)} に1回だけ、山があります。この画面の DB は、問いの残し方に、1日の平均を足したものです。グラフは、残っている値のうち、いちばん細かい値で描きます。`;

export const RETAIN_DONE = `${AGES.length}つの時点を見ました。日がたつほど、グラフを描く値は粗く、少なくなりました。`;

export const RETAIN_PRODUCT =
  "文書の例: InfluxDB の文書は、時間の窓ごとに集計して別のバケットに書く task を、ディスクの使用量を減らす使い方として載せています。例は1時間ごとの平均で、集計の関数を max にすれば最大も残せます。バケットの保持期間を過ぎた値は消され、消す処理は既定で30分ごとに、まとまり（shard group）ごとに動きます。facility-point-gateway は値を送るだけで、残し方は受け取るクラウドの側で決めます。";

// ---------------------------------------------------------------- 予想

export interface RetainVariant {
  id: string;
  holdout?: boolean;
  /** The six reads of 13:00〜13:50, ℃. */
  values: readonly number[];
  /** Days later the graph is looked at. */
  ageDays: number;
}

const HOUR_A = [24.5, 24.6, 29.5, 24.6, 24.6, 24.6] as const;

export const RETAIN_VARIANTS: readonly RetainVariant[] = [
  { id: "7-4-a", values: HOUR_A, ageDays: 182 },
  { id: "7-4-b", values: HOUR_A, ageDays: 20 },
  { id: "7-4-h", holdout: true, values: [24.5, 24.6, 29.5, 29.0, 24.6, 24.6], ageDays: 182 },
];

const ageText = (d: number) => (d === 182 ? "半年後" : `${d}日後`);

export function retainVars(v: RetainVariant): Record<string, string> {
  const right = hourSeenHighest(v.values, v.ageDays, RAW_DAYS, HOUR_DAYS);
  const mean = aggregate(v.values, "mean");
  const peak = aggregate(v.values, "max");
  const first = aggregate(v.values, "first");
  const raw = v.ageDays < RAW_DAYS;
  return {
    when: ageText(v.ageDays),
    right: fmt(right),
    w1: fmt(raw ? mean : peak),
    w2: fmt(first),
    answer: raw
      ? `${fmt(right)}℃です。${ageText(v.ageDays)}は、生の値がまだ残っている${RAW_DAYS}日のうちなので、グラフは10分ごとの値で描き、13:20 の山が見えます。次の画面で、もっとあとに見たときと比べましょう。`
      : `${fmt(right)}℃です。生の値は${RAW_DAYS}日で消え、グラフは13時台の6個の平均（${fmt(mean)}℃）1つで描きます。山の ${fmt(peak)}℃ は、ほかの5個と均されて見えなくなります。次の画面で、日がたつとグラフがどう変わるかを見ましょう。`,
  };
}

export function predictLines(v: RetainVariant): string[] {
  return [
    "AHU-1 の還気温度を10分ごとに読み、クラウドの時系列DBにためる",
    `ある日の13時台: ${v.values.map((x, i) => `13:${i}0 ${fmt(x)}`).join("・")}（℃）`,
    `残し方: 生の値は${RAW_DAYS}日。1時間ごとの平均は、別の系列に1年`,
    "グラフは、残っている値のうち、いちばん細かい値で描く",
  ];
}

// ---------------------------------------------------------------- 確認

export const CHECK_LINES: readonly string[] = [
  "AHU-1.SA-T（給気温度）: 10分ごとに読む",
  "冷房が止まると、20分ほど 20℃ を超えることがある（10分ごとの読み取りの2回に入る）",
  `生の値の保持期間: ${RAW_DAYS}日`,
];

/** The 解説's example hour: four reads at 18.0℃ and two at 21.0℃. */
export const CHECK_HOUR = [18.0, 18.0, 21.0, 21.0, 18.0, 18.0] as const;
export const CHECK_MEAN = aggregate(CHECK_HOUR, "mean");
export const CHECK_MAX = aggregate(CHECK_HOUR, "max");
export const ROWS_HOUR_YEAR = rowsPerYear(60);
export const ROWS_RAW_YEAR = rowsPerYear(TOUCH_INTERVAL_MIN);

// ---------------------------------------------------------------- sheet

export function retainSheetStage(v: RetainVariant, step: "predict" | "check"): string {
  const lines = step === "predict" ? predictLines(v) : CHECK_LINES;
  return [
    `画面の図（${step === "predict" ? "問い" : "確認"}の上に出ます）:`,
    "",
    ...lines.map((l) => `- ${l}`),
  ].join("\n");
}

export function retainSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...RETAIN_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${RETAIN_PREMISE_LEAD}${RETAIN_PREMISE}`,
    "",
    `ボタン: ${AGES.map((a) => `「${AGE_LABEL[a]}」`).join("・")}。押すと、その日の0時〜24時のグラフと、「描く値」「いちばん高い値」「この日の値の数」が出ます。`,
    "",
    "ためすこと: 3つのボタンを1つずつ押す。",
    "",
    "押したあとに出る文（そのボタンを押すまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...AGES.map((a) => {
      const v = ageView(a);
      return `- 「${AGE_LABEL[a]}」: 描く値 ${v.drawn}・いちばん高い値 ${fmt(v.top.value)}℃（${v.topAt}）・値の数 ${v.readings.length}。下に「${ageNote(a)}」`;
    }),
    `- 3つとも押すと: 「${RETAIN_DONE}」`,
  ].join("\n");
}

export { fmt as fmtC };
