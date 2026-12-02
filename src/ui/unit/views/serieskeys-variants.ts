import { addedSeries, type KeyColumn, maxSeries, QUALITY_VALUES, seriesAfter } from "../../../engine";

/**
 * Unit 7-6: how many series the columns that tell series apart make (7-2), and whether that
 * number stops growing. The 予想 counts the most series of two sites (quality as a column) or two
 * gateways (unit as a column) after a month; 触る adds unit, quality and measurement_id to tag_name
 * for 12 points read every 10 minutes and shows the most series after a day, 30 days and a year.
 * Every number comes from src/engine/serieskeys.ts.
 *
 * Product facts (facility-point-gateway): json_v1 items carry measurement_id (a UUIDv5 of
 * gateway_id|tag_name|timestamp-second, model.py idempotency_key) and the read's timestamp; quality
 * is one of good・uncertain・bad・comm_error (model.py Quality); its /metrics renders failing points
 * as a count, never one series per tag (metrics.py). Kept to the words panel and the product card.
 */

const QUALITY_KINDS = QUALITY_VALUES.length;
export const UNIT_KINDS = ["℃", "%", "kW", "kWh"] as const;

// ---------------------------------------------------------------- 予想

export interface SeriesVariant {
  id: string;
  holdout?: boolean;
  /** "site": sites, each with one gateway; "gw": gateways of one site. */
  group: "site" | "gw";
  groups: number;
  points: number;
  /** The extra column besides the group's column and tag_name. */
  extra: "quality" | "unit";
}

export const SERIES_VARIANTS: readonly SeriesVariant[] = [
  { id: "7-6-a", group: "site", groups: 2, points: 25, extra: "quality" },
  { id: "7-6-b", group: "gw", groups: 2, points: 40, extra: "unit" },
  { id: "7-6-h", holdout: true, group: "site", groups: 3, points: 15, extra: "quality" },
];

const SITES = ["site-a", "site-b", "site-c"] as const;
const GWS = ["GW-1", "GW-2", "GW-3"] as const;

/** Values the extra column takes for one point: quality all 4, unit one per point. */
const perPoint = (v: SeriesVariant) => (v.extra === "quality" ? QUALITY_KINDS : 1);
/** The kinds a reader might multiply by: quality's 4 values, or the 4 units in use. */
const shownKinds = (v: SeriesVariant) => (v.extra === "quality" ? QUALITY_KINDS : UNIT_KINDS.length);

export function predictNumbers(v: SeriesVariant): { right: number; w1: number; w2: number; pairs: number } {
  const pairs = maxSeries([v.groups, v.points]);
  return {
    right: maxSeries([v.groups, v.points, perPoint(v)]),
    // quality: forgetting the column; unit: multiplying by the units in use
    w1: v.extra === "quality" ? pairs : maxSeries([v.groups, v.points, shownKinds(v)]),
    w2: addedSeries([v.groups, v.points, shownKinds(v)]),
    pairs,
  };
}

export function seriesVars(v: SeriesVariant): Record<string, string> {
  const n = predictNumbers(v);
  const k = shownKinds(v);
  const answer =
    v.extra === "quality"
      ? `${n.right}本です。現場と点の組が ${v.groups} × ${v.points} = ${n.pairs}通りあり、それぞれが quality の${k}種類で分かれるので、${n.pairs} × ${k} = ${n.right}本です。${k} を足した ${n.w2}本ではありません。quality はどの回も${k}種類のどれかなので、1か月たっても ${n.right}本より増えません。`
      : `${n.right}本です。2台の点を合わせて ${v.groups} × ${v.points} = ${n.pairs}点。unit は点ごとに1つに決まっているので、unit で系列は分かれず、${n.pairs}本のままです。単位の${k}種類を掛けた ${n.w1}本にはなりません。1か月たっても ${n.right}本です。`;
  return {
    right: String(n.right),
    w1: String(n.w1),
    w2: String(n.w2),
    answer: `${answer}次の画面で、列を足して、日がたつと系列の数がどう変わるかを見ましょう。`,
  };
}

export function predictFacts(v: SeriesVariant): string[] {
  const head =
    v.group === "site"
      ? `現場: ${SITES.slice(0, v.groups).join("・")}。それぞれのゲートウェイが ${v.points}点を10分ごとに送る`
      : `現場: site-a。${GWS.slice(0, v.groups).join(" と ")} が、それぞれ別の ${v.points}点を10分ごとに送る`;
  const keys = v.group === "site" ? "site_id・tag_name・quality" : "gateway_id・tag_name・unit";
  const extra =
    v.extra === "quality"
      ? `quality: 読んだ回ごとに ${QUALITY_VALUES.join("・")} のどれか（どの点にも${QUALITY_KINDS}種類すべてが出たとして数える）`
      : `unit: 点ごとに1つに決まっていて変わらない。使っている単位は ${UNIT_KINDS.join("・")}`;
  return [
    head,
    `系列を分ける列: ${keys}`,
    extra,
    "系列: 系列を分ける列の値の組が1つでも違えば、別の系列（7-2）",
  ];
}

// ---------------------------------------------------------------- 触る

export const TOUCH_POINTS = 12;
export const TOUCH_INTERVAL_MIN = 10;
export const DAYS = [1, 30, 365] as const;
export const DAY_LABEL: Record<(typeof DAYS)[number], string> = { 1: "1日後", 30: "30日後", 365: "1年後" };

export type ColKey = "unit" | "quality" | "measurement_id";
export const COLS: readonly ColKey[] = ["unit", "quality", "measurement_id"];
export const COL_SPEC: Record<ColKey, KeyColumn> = {
  unit: { kinds: 1 },
  quality: { kinds: QUALITY_KINDS },
  measurement_id: { kinds: 1, perRead: true },
};

export interface SeriesSim {
  on: Set<ColKey>;
  last: ColKey | null;
  tasks: Record<ColKey, boolean>;
  done: boolean;
}

export function seriesSim(actions: readonly Record<string, unknown>[]): SeriesSim {
  const on = new Set<ColKey>();
  let last: ColKey | null = null;
  const tasks: Record<ColKey, boolean> = { unit: false, quality: false, measurement_id: false };
  for (const a of actions) {
    if (a.action !== "col" || !COLS.includes(a.col as ColKey)) continue;
    const c = a.col as ColKey;
    if (on.has(c)) on.delete(c);
    else on.add(c);
    last = c;
    // Each task is seen with that column on and no per-read column hiding it.
    if (on.has(c) && (c === "measurement_id" || !on.has("measurement_id"))) tasks[c] = true;
  }
  return { on, last, tasks, done: COLS.every((c) => tasks[c]) };
}

export function countsFor(on: ReadonlySet<ColKey>): number[] {
  const cols = COLS.filter((c) => on.has(c)).map((c) => COL_SPEC[c]);
  return DAYS.map((d) => seriesAfter(TOUCH_POINTS, TOUCH_INTERVAL_MIN, d, cols));
}

const grouped = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
export const countText = (n: number) => `${grouped(n)}本`;

export function keysText(on: ReadonlySet<ColKey>): string {
  return ["tag_name", ...COLS.filter((c) => on.has(c))].join("・");
}

/** What the screen says for the columns now on. */
export function stateNote(on: ReadonlySet<ColKey>): string {
  const [day, , year] = countsFor(on);
  const keys = keysText(on);
  if (on.has("measurement_id")) {
    const q = on.has("quality")
      ? "1回の読みで quality は1つに決まるので、quality を入れても数は変わりません。"
      : "";
    return `${keys}: measurement_id は読んだ回ごとに違うので、読むたびに新しい系列ができます。${q}1日で ${countText(day ?? 0)}、1年後は ${countText(year ?? 0)}で、日がたつほど増え続けます。`;
  }
  if (on.has("quality"))
    return `${keys}: 1つの点が quality の${QUALITY_KINDS}種類で分かれ、いちばん多くて ${TOUCH_POINTS} × ${QUALITY_KINDS} = ${countText(day ?? 0)}です。1年後も ${countText(year ?? 0)}で、それより増えません。`;
  if (on.has("unit"))
    return `${keys}: unit は点ごとに1つなので、系列は分かれません。${countText(day ?? 0)}のままです。`;
  return `${keys}: 点ごとに1本で、${countText(day ?? 0)}です。`;
}

export const TASKS: readonly { key: ColKey; label: string; doneText: string }[] = [
  { key: "unit", label: "unit を足す", doneText: "系列の数は変わりませんでした。" },
  { key: "quality", label: "quality を足す", doneText: "増えましたが、日がたっても同じ数でした。" },
  { key: "measurement_id", label: "measurement_id を足す", doneText: "日がたつほど、増え続けました。" },
];

export const SERIES_WORDS: readonly [string, string][] = [
  [
    "系列を分ける列",
    "7-2 で見た、どの系列かを分ける列です。値の組が1つでも違えば、別の系列になります。DB によってはタグ（InfluxDB）・ラベル（Prometheus）と呼びます。",
  ],
  ["unit", "点ごとに決まった単位の文字です（4-7）。"],
  ["quality", `読んだ回ごとに、${QUALITY_VALUES.join("・")} のどれかが入ります（5-1）。`],
  [
    "measurement_id",
    "この製品が1件ごとに付ける番号です。gateway_id・tag_name・読んだ時刻（秒まで）から作るので、読んだ回ごとに違います（6-4）。",
  ],
  [
    "いちばん多い場合",
    `1日後・30日後・1年後の数は、それまでにできた系列の合計です。quality は、どの点にも${QUALITY_KINDS}種類すべてが出たとして数えます。`,
  ],
];

export const SERIES_DONE =
  "時がたつほど値の種類が増え続ける列（読んだ回ごとに新しい値になる列など）を入れると、系列の数も増え続けました。";

export const TOUCH_SCENE = `問いとは別の場面です。site-a の GW-1 が、AHU-1 などの ${TOUCH_POINTS}点を${TOUCH_INTERVAL_MIN}分ごとに送ります。tag_name は、いつも系列を分ける列に入れます。`;

// ---------------------------------------------------------------- figures

export const CHECK_FACTS: readonly string[] = [
  "届く値: 2つの現場から合わせて 300点、10分ごと（json_v1）",
  "1件の項目: site_id・gateway_id・tag_name・timestamp・value・unit・quality・measurement_id など",
];

export function seriesSheetStage(v: SeriesVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return ["画面の図（問いの上に出ます）: 送る点", "", ...predictFacts(v).map((f) => `- ${f}`)].join("\n");
  return ["画面の図（確認の上に出ます）: 質問の点", "", ...CHECK_FACTS.map((f) => `- ${f}`)].join("\n");
}

export function seriesSheetTouch(): string {
  const steps: ColKey[][] = [["unit"], ["unit", "quality"], ["unit", "quality", "measurement_id"]];
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...SERIES_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面の図: ${TOUCH_SCENE} 系列を分ける列と、${DAYS.map((d) => DAY_LABEL[d]).join("・")}の系列の数（いちばん多い場合）が出る。はじめは tag_name だけで、どの日も ${countText(TOUCH_POINTS)}。`,
    "",
    `操作: 系列を分ける列に足す項目のボタン（${COLS.join("・")}）。押すたびに足す・外すが切り替わる。`,
    "",
    `ためすこと（${TASKS.length}つ）:`,
    "",
    ...TASKS.map((t, i) => `${i + 1}. ${t.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）。文は、いま入っている列の組み合わせごとに変わります。ためすことを上から押したときの文:",
    "",
    ...steps.map((s) => {
      const on = new Set(s);
      return `- ${keysText(on)}（${countsFor(on).map(countText).join("・")}）: 「${stateNote(on)}」`;
    }),
    ...TASKS.map((t) => `- ${t.label}: 「${t.doneText}」`),
    `- 全部終えると: 「${SERIES_DONE}」`,
  ].join("\n");
}
