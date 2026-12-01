import {
  type DbRecord,
  dayRecords,
  hhmm,
  SAMPLE_GATEWAY,
  SAMPLE_SITE,
  sampleDayRecords,
  seriesCount,
} from "../../../engine";

/**
 * Unit 7-2 「系列を分ける列と値の列」: the items of one json_v1 item (facility-point-gateway's
 * src/gateway/output/json_v1.py) sorted, card by card, into the columns that tell series apart and
 * the columns recorded with each read. Every series count comes from src/engine/tsdb.ts
 * (seriesCount over the records shown on the stage).
 *
 * Points: AHU-1.RA-T (還気温度) and AHU-1.SA-T (給気温度) as in 3-1 and 6-2. In the 確認, AHU-7's
 * fan overload (0 過負荷・1 正常) is 4-3's point; the product sends a Modbus bit as true / false.
 */

export type Col = "series" | "read";
export const COLS: readonly Col[] = ["series", "read"];
export const COL_LABEL: Readonly<Record<Col, string>> = {
  series: "系列を分ける列",
  read: "読んだ回ごとに記録する列",
};

/** The time column, placed already (not a card). */
export const TIME_KEY = "timestamp";
export const TIME_LABEL = "時刻の列";

/** The records on the stage: two points read at 13:00, 13:10 and 13:20 yesterday. */
export const STAGE_POINTS = [
  { tag_name: "AHU-1.RA-T", name: "還気温度", unit: "℃", values: [24.1, 24.3, 24.2] },
  { tag_name: "AHU-1.SA-T", name: "給気温度", unit: "℃", values: [16.1, null, 16.2] },
] as const;
export const STAGE_MINUTES = [13 * 60, 13 * 60 + 10, 13 * 60 + 20] as const;
/** The read of AHU-1.SA-T at 13:10 failed (5-1: value null, quality comm_error). */
const FAILED = { tag: "AHU-1.SA-T", minute: 13 * 60 + 10 };

export const STAGE_RECORDS: readonly DbRecord[] = STAGE_MINUTES.flatMap((m, i) =>
  STAGE_POINTS.map((p) => {
    const failed = p.tag_name === FAILED.tag && m === FAILED.minute;
    return {
      time: hhmm(m),
      site_id: SAMPLE_SITE,
      gateway_id: SAMPLE_GATEWAY,
      tag_name: p.tag_name,
      unit: p.unit,
      value: failed ? null : (p.values[i] ?? null),
      quality: failed ? "comm_error" : "good",
      measurement_id: `${SAMPLE_GATEWAY}|${p.tag_name}|${hhmm(m)}`,
    };
  }),
);

/** The columns that tell series apart when every card is sorted right. */
export const RIGHT_TAGS = ["tag_name", "site_id", "unit", "gateway_id"] as const;

/** Series in the stage records when `extra` is also a column that tells series apart. */
export const seriesWith = (extra?: string): number =>
  seriesCount(STAGE_RECORDS, extra ? [...RIGHT_TAGS, extra] : [...RIGHT_TAGS]);

export interface Card {
  key: string;
  /** The value shown on the card, as in the json_v1 item. */
  shown: string;
  col: Col;
  /** Said after a right pick. */
  note: string;
}

const N = STAGE_RECORDS.length;

/**
 * Seven cards for two picks (more cards than answers, L-043). The last card is not the only one
 * left of its pick, and measurement_id (the hardest) is in the middle.
 */
export const CARDS: readonly Card[] = [
  {
    key: "tag_name",
    shown: '"AHU-1.RA-T"',
    col: "series",
    note: `そうです。tag_name は点ごとに決まった名前で、読んだ回では変わりません。この${N}件は、tag_name で ${seriesWith()}本の系列（AHU-1.RA-T と AHU-1.SA-T）に分かれます。`,
  },
  {
    key: "value",
    shown: "24.1",
    col: "read",
    note: `そうです。value は読んだ回ごとに変わります。系列を分ける列に入れると、この${N}件は ${seriesWith("value")}本の系列に分かれ、1つの点の値が1本に並びません。`,
  },
  {
    key: "site_id",
    shown: `"${SAMPLE_SITE}"`,
    col: "series",
    note: "そうです。site_id は gateway.yaml に書く現場の名前で、このゲートウェイが送る件には同じ値が入ります。現場で絞り込むときに使います。",
  },
  {
    key: "measurement_id",
    shown: '"…"（1件ごとに違う）',
    col: "read",
    note: `そうです。measurement_id は、ゲートウェイ・tag_name・読んだ時刻から作る、1件ごとに違う番号です。送り直しで同じ1件が2回届いたときに見分けるために使います。系列を分ける列に入れると、この${N}件は ${seriesWith("measurement_id")}本の系列に分かれます。`,
  },
  {
    key: "unit",
    shown: '"℃"',
    col: "series",
    note: "そうです。unit は points.csv に書いた単位で、点ごとに決まり、読んだ回では変わりません。",
  },
  {
    key: "quality",
    shown: '"good"',
    col: "read",
    note: `そうです。quality は読んだ回ごとに決まります（5-1）。系列を分ける列に入れると、AHU-1.SA-T の通信が切れた ${hhmm(FAILED.minute)} の回だけが別の系列になり、この${N}件は ${seriesWith("quality")}本の系列に分かれます。`,
  },
  {
    key: "gateway_id",
    shown: `"${SAMPLE_GATEWAY}"`,
    col: "series",
    note: "そうです。gateway_id は送ったゲートウェイの名前で、gateway.yaml に書きます。同じゲートウェイの点なら、どの件にも同じ値が入ります。",
  },
];

export const RETRY = "その項目の値が、読んだ回ごとに変わるかを見て、もう一度選びましょう。";

export interface SeriesProgress {
  sorted: string[];
  current: Card | null;
  last: { card: Card; pick: Col; right: boolean } | null;
  done: boolean;
}

const isCol = (x: unknown): x is Col => (COLS as readonly unknown[]).includes(x);

/** Cards sorted, in order, from `sort` actions (read defensively). */
export function seriesProgress(actions: readonly Record<string, unknown>[]): SeriesProgress {
  const sorted: string[] = [];
  let last: SeriesProgress["last"] = null;
  const cur = () => CARDS.find((c) => !sorted.includes(c.key)) ?? null;
  for (const a of actions) {
    if (a.action !== "sort" || !isCol(a.pick)) continue;
    const c = cur();
    if (!c || a.card !== c.key) continue;
    const right = a.pick === c.col;
    if (right) sorted.push(c.key);
    last = { card: c, pick: a.pick, right };
  }
  const current = cur();
  return { sorted, current, last, done: current === null };
}

export const seriesFeedback = (last: NonNullable<SeriesProgress["last"]>): string =>
  last.right ? last.card.note : RETRY;

/** The DB's columns placed so far, by kind. */
export function placed(sorted: readonly string[]): Record<Col | "time", string[]> {
  return {
    series: CARDS.filter((c) => c.col === "series" && sorted.includes(c.key)).map((c) => c.key),
    read: CARDS.filter((c) => c.col === "read" && sorted.includes(c.key)).map((c) => c.key),
    time: [TIME_KEY],
  };
}

/** 「ことば」 of 触る. */
export const SERIES_WORDS: readonly [string, string][] = [
  ["系列", "同じものを測った値を、時刻の順に並べたひと続きです。グラフの1本の線になります。"],
  [
    "json_v1 の1件",
    "1-8・3-1 で見た、ゲートウェイが読んだ回ごとに送る1件です。クラウドの DB は、この1件の項目を列に分けて入れます。読んだ時刻（timestamp）は、7-1 で見た時刻の列に入れます。",
  ],
];

export const SERIES_DONE = `${CARDS.length}枚を振り分けました。系列を分けたのは、点ごとや現場ごとに決まっていて、読んだ回では変わらない項目でした。読んだ回ごとに変わる項目を系列を分ける列に入れると、1つの点が何本もの系列に分かれます。InfluxDB や Prometheus の文書には、この分け方が、タグとフィールド、ラベルという言葉で出てきます。`;

// ---------------------------------------------------------------- 予想

export interface SeriesVariant {
  id: string;
  holdout?: boolean;
  /** The points of AHU-1 sent (tag_name). */
  points: readonly string[];
  /** Read interval in minutes. */
  interval: number;
}

export const SERIES_VARIANTS: readonly SeriesVariant[] = [
  { id: "7-2-a", points: ["AHU-1.RA-T", "AHU-1.SA-T"], interval: 10 },
  { id: "7-2-b", points: ["AHU-1.RA-T", "AHU-1.SA-T", "AHU-1.RA-RH"], interval: 10 },
  { id: "7-2-h", holdout: true, points: ["AHU-1.RA-T", "AHU-1.SA-T"], interval: 5 },
];

/** Series in a day of the version's points, with the columns that tell series apart sorted right. */
export const variantSeries = (v: SeriesVariant): number =>
  seriesCount(
    sampleDayRecords(
      v.points.map((tag_name) => ({ tag_name, unit: tag_name.endsWith("RH") ? "%" : "℃" })),
      v.interval,
    ),
    [...RIGHT_TAGS],
  );

export function seriesVars(v: SeriesVariant): Record<string, string> {
  const right = variantSeries(v);
  const recs = dayRecords(v.points.length, v.interval);
  return {
    n: String(v.points.length),
    e: `${v.interval}分`,
    right: String(right),
    w1: "1",
    w2: String(recs),
    answer: `${right}本です。この単元のクラウドの DB は、点（tag_name）ごとに系列を分けます。1日の ${recs}件は、${right}本の系列に ${recs / right}件ずつ、時刻の順に並びます。次の画面で、送る1件のどの項目で系列を分けるかを見ていきましょう。`,
  };
}

// ---------------------------------------------------------------- 確認

export const CHECK_POINTS = [
  { tag: "AHU-1.RA-T", short: "還気温度", what: "AHU-1 の還気温度", value: "24.1 など（℃）" },
  {
    tag: "AHU-7.FAN-OL",
    short: "ファンの過負荷",
    what: "AHU-7 のファンの過負荷（0 が過負荷・1 が正常）",
    value: "true か false",
  },
] as const;

/** A day of AHU-7's overload point: normal, then overload once, then normal again. */
const OVERLOAD_DAY: readonly DbRecord[] = [true, true, false, true].map((value, i) => ({
  tag_name: "AHU-7.FAN-OL",
  site_id: SAMPLE_SITE,
  value,
  time: hhmm(i * 10),
}));

/** Series of AHU-7's overload point with value as a column that tells series apart (engine). */
export const OVERLOAD_SERIES_WITH_VALUE = seriesCount(OVERLOAD_DAY, ["tag_name", "site_id", "value"]);
export const OVERLOAD_SERIES = seriesCount(OVERLOAD_DAY, ["tag_name", "site_id"]);

// ---------------------------------------------------------------- sheet

export function seriesSheetStage(v: SeriesVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）:",
      "",
      `- AHU-1: ${v.points.length}点を ${v.interval}分ごとに読む`,
      "- ゲートウェイ: 読んだ回ごとに json_v1 の1件を送る（1-8・3-1）",
      "- クラウドの DB: 昨日の1日分をためた",
    ].join("\n");
  return [
    "画面の図（確認の上に出ます）:",
    "",
    ...CHECK_POINTS.map((p) => `- ${p.tag}（${p.short}）: ${p.value}`),
  ].join("\n");
}

export const recordLine = (r: DbRecord): string =>
  `${r.time}  ${r.tag_name}  value=${r.value === null ? "null" : String(r.value)}  quality=${r.quality}`;

/** The 触る screen as text for `npm run sheet`. */
export function seriesSheetTouch(): string {
  const picks = COLS.map((c) => COL_LABEL[c]).join("／");
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...SERIES_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `ためすこと: AHU-1.RA-T を読んだ回の json_v1 の1件から、項目のカードが1枚ずつ出ます（${CARDS.length}枚。選ぶものは ${COLS.length}つなので、同じものになるカードもあります）。それぞれ「クラウドの DB では、どの列に入れる？」に ${picks} から選びます。timestamp は、はじめから${TIME_LABEL}に入っています。`,
    "",
    ...CARDS.map((c, i) => `- カード${i + 1}: "${c.key}": ${c.shown}`),
    "",
    `画面の下には、DB の列（${COL_LABEL.series}・${COL_LABEL.read}・${TIME_LABEL}）に振り分け終えた項目と、昨日 13:00〜13:20 に送った${STAGE_RECORDS.length}件が出ています。`,
    "",
    ...STAGE_RECORDS.map((r) => `  ${recordLine(r)}`),
    "",
    "選んだあとに出る文（そのカードで選ぶまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...CARDS.map((c, i) => `- カード${i + 1}: 違うものを選ぶと「${RETRY}」、合うものを選ぶと「${c.note}」`),
    `- 全部終えると: 「${SERIES_DONE}」`,
  ].join("\n");
}
