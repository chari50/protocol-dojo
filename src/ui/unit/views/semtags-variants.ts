import {
  findByMarkers,
  findByName,
  parseMarkers,
  SEM_PREDICT_POINTS,
  SEM_TOUCH_POINTS,
  type TaggedPoint,
} from "../../../engine";

/**
 * Unit 7-7 「名前で探すか、印で探すか」: the same kind of point is named differently in every
 * building, so a search by the letters of a name misses the other buildings. A search by markers
 * (Project Haystack words such as "return air temp sensor") picks every point that carries all
 * the markers asked for. Counts come from src/engine/semtags.ts with the scenes of
 * deep-7-7-8-8-scenes.ts. The term word, and the product's column for markers (whose English
 * name translates into it), stay off this screen until the 用語 step (L-290).
 */

// ---------------------------------------------------------------- 予想

export interface SemVariant {
  id: string;
  holdout?: boolean;
  /** The markers searched for. */
  query: string;
  /** The misreading that skips one marker of the query. */
  loose: string;
  /** The misreading that searches the names for these letters. */
  nameText: string;
}

export const SEM_VARIANTS: readonly SemVariant[] = [
  { id: "7-7-a", query: "return air temp sensor", loose: "return air sensor", nameText: "RA-T" },
  { id: "7-7-b", query: "air temp sensor", loose: "air sensor", nameText: "温度" },
  { id: "7-7-h", holdout: true, query: "return air sensor", loose: "air sensor", nameText: "RA-" },
];

export const SEARCH_RULE = "探し方: 書いた印を全部持つ点を拾う。名前の文字は見ない";
export const PREDICT_CAPTION = "A館・B館・C館の点（名前 ─ 書いた印）";

const label = (p: TaggedPoint) => `${p.site}の ${p.name}`;

export function predictCounts(v: SemVariant) {
  const q = parseMarkers(v.query);
  const found = findByMarkers(SEM_PREDICT_POINTS, q);
  const skipped = SEM_PREDICT_POINTS.filter((p) => !found.includes(p));
  // The point left out that the loose reading would have picked (or the first left out).
  const loose = findByMarkers(SEM_PREDICT_POINTS, parseMarkers(v.loose));
  const near = skipped.find((p) => loose.includes(p)) ?? skipped[0];
  return {
    found,
    near,
    lacks: near ? q.filter((m) => !near.markers.includes(m)) : [],
    right: found.length,
    loose: loose.length,
    byName: findByName(SEM_PREDICT_POINTS, v.nameText).length,
  };
}

export function semVars(v: SemVariant): Record<string, string> {
  const n = predictCounts(v);
  const left = n.near ? `${label(n.near)} は ${n.lacks.join("・")} を持たないので、拾いません。` : "";
  return {
    q: v.query,
    right: String(n.right),
    w1: String(n.byName),
    w2: String(n.loose),
    answer: `${n.right}点です。印「${v.query}」を全部持つのは、${n.found.map(label).join("・")} です。名前の文字は見ないので、名前の書き方が違う建物の点も拾います。${left}次の画面で、名前で探すのと、印で探すのを比べましょう。`,
  };
}

export function predictRows(): string[] {
  return SEM_PREDICT_POINTS.map((p) => `${p.site} ${p.name} ─ ${p.markers.join(" ")}`);
}

export function predictLines(): string[] {
  return [SEARCH_RULE, PREDICT_CAPTION, ...predictRows()];
}

// ---------------------------------------------------------------- 触る

export const RETURN_SET = "return air temp sensor";
export const DISCHARGE_SET = "discharge air temp sensor";
export const MARKER_SETS = [RETURN_SET, DISCHARGE_SET] as const;
export type MarkerSet = (typeof MARKER_SETS)[number];
export const NAME_TEXT = "RA-T";

export const TASKS = [
  { id: "name", title: `名前に ${NAME_TEXT} を含む点を探す` },
  { id: "return", title: `還気温度の2点に ${RETURN_SET} を付けて、印で探す` },
  { id: "discharge", title: `AHU-1.SA-T に ${DISCHARGE_SET} を付けて、もう一度、印で探す` },
] as const;
export type TaskId = (typeof TASKS)[number]["id"];

export type How = "name" | "markers";

export interface SemTouch {
  /** Marker set per point name (absent = none). */
  tags: Readonly<Record<string, MarkerSet>>;
  last: { how: How; tags: Readonly<Record<string, MarkerSet>> } | null;
  done: TaskId[];
  all: boolean;
}

const RETURN_POINTS = SEM_TOUCH_POINTS.filter((p) => p.about === "還気温度").map((p) => p.name);
const SUPPLY_POINT = SEM_TOUCH_POINTS.find((p) => p.about === "給気温度")?.name ?? "";

export function semTouch(actions: readonly Record<string, unknown>[]): SemTouch {
  const tags: Record<string, MarkerSet> = {};
  let last: SemTouch["last"] = null;
  const done: TaskId[] = [];
  const names = SEM_TOUCH_POINTS.map((p) => p.name);
  for (const a of actions) {
    if (a.action === "tag" && typeof a.point === "string" && names.includes(a.point)) {
      if (a.set === RETURN_SET || a.set === DISCHARGE_SET) tags[a.point] = a.set;
      else if (a.set === null) delete tags[a.point];
    } else if (a.action === "search" && (a.how === "name" || a.how === "markers")) {
      last = { how: a.how, tags: { ...tags } };
      let t: TaskId | null = null;
      if (a.how === "name") t = "name";
      else if (RETURN_POINTS.every((n) => tags[n] === RETURN_SET)) {
        t = tags[SUPPLY_POINT] === DISCHARGE_SET ? "discharge" : "return";
        if (t === "discharge" && !done.includes("return")) done.push("return");
      }
      if (t && !done.includes(t)) done.push(t);
    }
  }
  return { tags, last, done, all: done.length === TASKS.length };
}

/** The touch points with the markers given so far. */
export function taggedTouch(tags: Readonly<Record<string, MarkerSet>>): TaggedPoint[] {
  return SEM_TOUCH_POINTS.map((p) => ({
    ...p,
    markers: tags[p.name] ? parseMarkers(tags[p.name] ?? "") : [],
  }));
}

/** The lines shown after a search (engine: which points were picked). */
export function searchLines(how: How, tags: Readonly<Record<string, MarkerSet>>): string[] {
  const pts = taggedTouch(tags);
  const got = how === "name" ? findByName(pts, NAME_TEXT) : findByMarkers(pts, parseMarkers(RETURN_SET));
  const head = how === "name" ? `名前に ${NAME_TEXT} を含む点` : `印「${RETURN_SET}」を全部持つ点`;
  const lines = [
    got.length ? `${head}: ${got.map(label).join("・")}（${got.length}点）` : `${head}: なし（0点）`,
  ];
  for (const p of SEM_TOUCH_POINTS.filter((x) => !got.some((g) => g.name === x.name))) {
    const why =
      how === "name" ? `名前に ${NAME_TEXT} がない` : tags[p.name] ? `印は ${tags[p.name]}` : "印がまだない";
    lines.push(`拾わなかった点: ${label(p)}（説明: ${p.about}。${why}）`);
  }
  return lines;
}

export const SEM_WORDS: readonly [string, string][] = [
  [
    "点の名前",
    "建物ごとに、作った会社や人が決めます。同じ還気温度でも、A館は AHU-1.RA-T、B館は 北空調機 還気温度 です。",
  ],
  [
    "印（marker）",
    "点が何を測るかを表す、決まった英語の語です。ここでは Project Haystack の語を使います（return＝還気、discharge＝給気、air＝空気、temp＝温度、sensor＝測る点）。Haystack では点に point の印も付けますが、ここでは略します。",
  ],
  ["印で探す", "探す語を全部持つ点を拾います。名前の文字は見ません。"],
  ["名前で探す", "名前に、探す文字が入っている点を拾います。"],
];

export const SEM_PREMISE =
  "問いとは別の場面です。A館と B館の点が、同じクラウドの DB に入っています。説明は、それぞれの建物の点の一覧に書いてある、何の点かの説明です。はじめは、どの点にも印がありません。点ごとのボタンで印を付け、下のボタンで探します。";

export const SEM_DONE = `${TASKS.length}つをためしました。名前で探すと、名前の書き方が違う B館の還気温度は拾えませんでした。印で探すと、建物が違っても、探した印を全部持つ点を拾い、給気温度の点は拾いませんでした。印は、建物の点の一覧の説明を見て付けました。`;

export const SEM_PRODUCT =
  "製品の例: facility-point-gateway の開発中の次の版（0.9。CHANGELOG の Unreleased）では、points.csv の semantic_tags の列に、点の印を空白で区切って書けます。Project Haystack の印（給気温度なら discharge air temp sensor）や、Brick の種類（brick:Supply_Air_Temperature_Sensor）のように書きます。印は、送る1件に tags の並びとして入ります（schema_version 1.1）。1つの点に16個まで、英字で始まり、英数字と _ : . - だけを使えます。ゲートウェイは書き方を確かめるだけで、何の点かは確かめないので、点の一覧で確かめて書くのは、設定する人の仕事です。";

// ---------------------------------------------------------------- 確認

export const CHECK_LINES: readonly string[] = [
  "A館 AHU-1.RA-T ─ A館の点の一覧の説明: 還気温度",
  "D館 空調3.RA-T ─ D館の点の一覧の説明: 室温（room air）",
  "つくるグラフ: 建物をまたいで、還気温度の点を並べる",
];

export const TERM_LINES: readonly string[] = [
  `A館 AHU-1.RA-T ─ ${RETURN_SET}`,
  `B館 北空調機 還気温度 ─ ${RETURN_SET}`,
];

// ---------------------------------------------------------------- sheet

export function semSheetStage(_v: SemVariant, step: "predict" | "check"): string {
  const lines = step === "predict" ? predictLines() : CHECK_LINES;
  return [
    `画面の図（${step === "predict" ? "問い" : "確認"}の上に出ます）:`,
    "",
    ...lines.map((l) => `- ${l}`),
  ].join("\n");
}

export function semSheetTouch(): string {
  const both: Record<string, MarkerSet> = Object.fromEntries(RETURN_POINTS.map((n) => [n, RETURN_SET]));
  const cases: { label: string; how: How; tags: Record<string, MarkerSet> }[] = [
    { label: "印を付ける前に、名前で探す", how: "name", tags: {} },
    { label: "印を付ける前に、印で探す", how: "markers", tags: {} },
    { label: `還気温度の2点に ${RETURN_SET} を付けて、印で探す`, how: "markers", tags: both },
    {
      label: `さらに AHU-1.SA-T に ${DISCHARGE_SET} を付けて、印で探す`,
      how: "markers",
      tags: { ...both, [SUPPLY_POINT]: DISCHARGE_SET },
    },
  ];
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...SEM_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${SEM_PREMISE}`,
    "",
    "点の一覧（はじめはどれも印なし）:",
    ...SEM_TOUCH_POINTS.map((p) => `- ${label(p)}（説明: ${p.about}）`),
    "",
    `ボタン: 点ごとに「${RETURN_SET}」「${DISCHARGE_SET}」（押した印を付ける。もう一度押すと外す）、「名前に ${NAME_TEXT} を含む点を探す」「印「${RETURN_SET}」で探す」。探すと、下に結果が出ます。`,
    "",
    "ためすこと:",
    ...TASKS.map((t, i) => `${i + 1}. ${t.title}`),
    "",
    "探したあとに出る文（その組で探すまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...cases.map((c) => `- ${c.label}: ${searchLines(c.how, c.tags).join(" / ")}`),
    `- ${TASKS.length}つためすと: 「${SEM_DONE}」`,
  ].join("\n");
}
