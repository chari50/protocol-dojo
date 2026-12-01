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
 * Points: AHU-1.RA-T (還気温度) and AHU-1.SA-T (給気温度) as in 3-1 and 6-2. The 確認 asks about
 * AHU-1.SA-T's failed 13:10 read (5-1: value null, quality comm_error), as on the 触る table.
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
  /** Said after a wrong pick: where to look, without the card's name or the answer. */
  retry: string;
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
    note: `そうです。tag_name は点ごとに決まった名前で、読んだ回では変わりません。この${N}件は、tag_name で ${seriesWith()}本の系列（AHU-1.RA-T と AHU-1.SA-T）に分かれます。InfluxDB の文書の言い方では、tag_name はタグに入れる項目です。`,
    retry: "下の表で、同じ点の行どうしを比べ、この項目が変わるかを見て、もう一度選びましょう。",
  },
  {
    key: "value",
    shown: "24.1",
    col: "read",
    note: `そうです。value は読んだ回ごとに変わります。系列を分ける列に入れると、この${N}件は ${seriesWith("value")}本の系列に分かれ、1つの点の値が1本に並びません。InfluxDB の文書の言い方では、value はフィールドに入れる項目です。`,
    retry: "下の表で、AHU-1.RA-T の3行を上から比べて、もう一度選びましょう。",
  },
  {
    key: "site_id",
    shown: `"${SAMPLE_SITE}"`,
    col: "series",
    note: "そうです。site_id は gateway.yaml に書く現場の名前で、このゲートウェイが送る件には同じ値が入ります。ほかの現場から届く件と分けて絞り込むときに使います。",
    retry: "ほかの現場やゲートウェイから届く件と並べたとき、どうなるかを考えて、もう一度選びましょう。",
  },
  {
    key: "measurement_id",
    shown: '"…"（1件ごとに違う）',
    col: "read",
    note: `そうです。measurement_id は、ゲートウェイ・tag_name・読んだ時刻から作る番号で、読んだ回ごとに違い、送り直しても変わりません。そのため、同じ1件が2回届いたことが分かります。系列を分ける列に入れると、この${N}件は ${seriesWith("measurement_id")}本の系列に分かれ、系列の数が読むたびに増え続けます。`,
    retry:
      "この項目は、読んだ時刻から作る番号です。同じ点を読んだ回どうしで、どうなるかを考えて、もう一度選びましょう。",
  },
  {
    key: "unit",
    shown: '"℃"',
    col: "series",
    note: "そうです。unit は points.csv に書いた単位で、点ごとに決まり、読んだ回では変わりません。points.csv で単位を直すと、そこから別の系列になります。",
    retry: "同じ点を読んだ回どうしで、この項目が変わるかを考えて、もう一度選びましょう。",
  },
  {
    key: "quality",
    shown: '"good"',
    col: "read",
    note: `そうです。quality は読んだ回ごとに決まります（5-1）。系列を分ける列に入れると、AHU-1.SA-T の通信が切れた ${hhmm(FAILED.minute)} の回だけが別の系列になり、この${N}件は ${seriesWith("quality")}本の系列に分かれます。`,
    retry: `下の表の ${hhmm(FAILED.minute)} の行を見て、もう一度選びましょう。`,
  },
  {
    key: "gateway_id",
    shown: `"${SAMPLE_GATEWAY}"`,
    col: "series",
    note: "そうです。gateway_id は送ったゲートウェイの名前で、gateway.yaml に書きます。同じゲートウェイの点なら、どの件にも同じ値が入ります。",
    retry: "同じ現場に、ゲートウェイがもう1台あるときを考えて、もう一度選びましょう。",
  },
];

/** The instruction above the cards (two picks, seven cards). */
export const SORT_HINT = `選ぶ列は${COLS.length}つです。同じ列に入るカードが何枚もあります。`;

/** Said under the table about the failed read (5-1): what a DB keeps of it. */
export const FAILED_NOTE = `${hhmm(FAILED.minute)} の ${FAILED.tag} は通信が切れた回です（5-1）。DB では value を入れず、quality だけを残します。`;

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
  last.right ? last.card.note : last.card.retry;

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

export const SERIES_DONE = `${CARDS.length}枚を振り分けました。系列を分けたのは、点ごとや現場ごとに決まっていて、読んだ回では変わらない項目でした。読んだ回ごとに変わる項目を系列を分ける列に入れると、1つの点が何本もの系列に分かれます。`;

/** Said after the term (AfterTerm): the words of the two documents read for this unit. */
export const SERIES_DOC_WORDS =
  "InfluxDB の文書は、系列を分ける列をタグ、読んだ回ごとに記録する列をフィールドと呼びます。Prometheus では、系列を分ける列をラベルと呼び、値は1つだけです。";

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

/**
 * The 確認's scene: AHU-1's 給気温度, whose 13:10 read failed (as on the 触る table), and a
 * cloud that also gets items from other sites. The wrong design renames tag_name for a failed
 * read, a per-read state put into a column that tells series apart (not a card's sentence, L-117).
 */
export const CHECK_LINES: readonly string[] = [
  `${FAILED.tag}（給気温度）: 10分ごとに読み、json_v1 で送る`,
  `昨日 ${hhmm(FAILED.minute)} の回: value null・quality comm_error`,
  "クラウド: ほかの現場のゲートウェイからも届く",
];

/** The suffix the wrong design adds to tag_name on a failed read. */
export const RENAMED_SUFFIX = "（切断）";

/** 13:00, 13:10 (failed) and 13:20 of AHU-1.SA-T, with tag_name renamed on the failed read. */
const RENAMED: readonly DbRecord[] = STAGE_MINUTES.map((m) => ({
  tag_name: m === FAILED.minute ? `${FAILED.tag}${RENAMED_SUFFIX}` : FAILED.tag,
  site_id: SAMPLE_SITE,
  time: hhmm(m),
}));

/** Series of the one point when tag_name is renamed on the failed read, and when it is not (engine). */
export const RENAMED_SERIES = seriesCount(RENAMED, ["tag_name", "site_id"]);
export const KEPT_SERIES = seriesCount(
  STAGE_RECORDS.filter((r) => r.tag_name === FAILED.tag),
  ["tag_name", "site_id"],
);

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
  return ["画面の図（確認の上に出ます）:", "", ...CHECK_LINES.map((l) => `- ${l}`)].join("\n");
}

/** The 触る table's caption: the read times, as 7-1 taught them (gateway_ts). */
export const RECS_CAPTION = `昨日 ${STAGE_MINUTES.map((m) => hhmm(m)).join("・")} に読んだ${STAGE_RECORDS.length}件（時刻は gateway_ts）`;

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
    `ためすこと: AHU-1.RA-T を読んだ回の json_v1 の1件から、項目のカードが1枚ずつ出ます（${CARDS.length}枚）。それぞれ「クラウドの DB では、どの列に入れる？」に ${picks} から選びます。timestamp は、はじめから${TIME_LABEL}に入っています。`,
    "",
    ...CARDS.map((c, i) => `- カード${i + 1}: "${c.key}": ${c.shown}`),
    "",
    `画面の下には、DB の列（${COL_LABEL.series}・${COL_LABEL.read}・${TIME_LABEL}）に振り分け終えた項目と、表「${RECS_CAPTION}」が出ています。`,
    "",
    ...STAGE_RECORDS.map((r) => `  ${recordLine(r)}`),
    "",
    `表の下の文: 「${FAILED_NOTE}」`,
    "",
    "選んだあとに出る文（そのカードで選ぶまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...CARDS.map((c, i) => `- カード${i + 1}: 違うものを選ぶと「${c.retry}」、合うものを選ぶと「${c.note}」`),
    `- 全部終えると: 「${SERIES_DONE}」`,
  ].join("\n");
}
