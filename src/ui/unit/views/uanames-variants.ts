import {
  indexAfterChange,
  nodeById,
  nodesByBrowseName,
  nodesByDisplayName,
  UA_BLDG_URI,
  UA_ENDPOINT,
  UA_NS0,
  UA_SERVER_URI,
  UA_TABLE_BEFORE,
  UA_TREE,
  type UaLocale,
  type UaNode,
  walkNodes,
} from "../../../engine";

/**
 * Unit 3-7 「OPC UA の木と3つの名前」: the OPC UA server of 1-7's data (opc.tcp://192.0.2.30:4840)
 * holds AHU-1 and AHU-4 (this unit's own). The learner opens points in the tree, compares the
 * three names, and switches the language the server answers in. The term's word (NodeId) is
 * never written on 触る: the field is 「読むときの指定」 there (L-055・L-166).
 */

export const PREDICT_POINT = "ns=2;s=AHU-1.RA-T";
const BLDG_INDEX = UA_TABLE_BEFORE.indexOf(UA_BLDG_URI);

// ---------------------------------------------------------------- 予想

export interface UaVariant {
  id: string;
  holdout?: boolean;
  /** The server's namespace table after the update. */
  after: readonly string[];
}

export const UA_VARIANTS: readonly UaVariant[] = [
  { id: "3-7-a", after: [UA_NS0, UA_SERVER_URI, "urn:vendor:diagnostics", "urn:vendor:energy", UA_BLDG_URI] },
  {
    id: "3-7-b",
    after: [
      UA_NS0,
      UA_SERVER_URI,
      "urn:vendor:diagnostics",
      "urn:vendor:energy",
      "urn:vendor:alarms",
      UA_BLDG_URI,
      "urn:vendor:history",
    ],
  },
  {
    id: "3-7-h",
    holdout: true,
    after: [
      UA_NS0,
      UA_SERVER_URI,
      "urn:vendor:diagnostics",
      "urn:vendor:energy",
      "urn:vendor:alarms",
      "urn:vendor:log",
      UA_BLDG_URI,
    ],
  },
];

export const variantIndex = (v: UaVariant): number => indexAfterChange(UA_TABLE_BEFORE, v.after, BLDG_INDEX);

export function uaVars(v: UaVariant): Record<string, string> {
  const n = variantIndex(v);
  return {
    right: `ns=${n}`,
    w1: `ns=${BLDG_INDEX}`,
    w2: `ns=${n + 1}`,
    answer: `ns=${n} です。ns= の番号は、サーバーの名前空間の一覧の中での位置で、先頭を 0 と数えます。更新後の一覧では、AHU-1 の名前空間 ${UA_BLDG_URI} の前に名前空間が増えたので、位置は ${BLDG_INDEX} から ${n} に動きました。番号は、つなぎ直したあとのセッションで変わることがあります。ns=${BLDG_INDEX} のまま読むと、ゲートウェイは ${v.after[BLDG_INDEX]} の中を探してしまい、AHU-1 の還気温度は見つかりません。URI と、識別子の s=AHU-1.RA-T は変わりません。先頭から1つずつ数えた ${n + 1} は、位置ではなく順番です。次の画面で、サーバーの木をたどってみましょう。`,
  };
}

// ---------------------------------------------------------------- 触る

/** Where a node sits in the tree (0: Objects, 1: a unit, 2: a point). */
export const depthOf = (n: UaNode): number =>
  n.nodeId === UA_TREE.nodeId ? 0 : (UA_TREE.children ?? []).some((c) => c.nodeId === n.nodeId) ? 1 : 2;

export const TREE_NODES: readonly UaNode[] = walkNodes(UA_TREE);

const must = (id: string): UaNode => {
  const n = nodeById(UA_TREE, id);
  if (!n) throw new Error(`uanames: no node ${id}`);
  return n;
};

export const AHU1_RA = must("ns=2;s=AHU-1.RA-T");
export const AHU4_RA = must("ns=2;i=5101");

/** The namespace URI behind a NodeId's ns= (0 when it is left out). */
export function uriOf(nodeId: string): { ns: number; uri: string } {
  const ns = Number(/^ns=(\d+);/.exec(nodeId)?.[1] ?? 0);
  return { ns, uri: UA_TABLE_BEFORE[ns] ?? "" };
}

export const LOCALES: readonly UaLocale[] = ["ja", "en"];
export const LOCALE_LABEL: Readonly<Record<UaLocale, string>> = { ja: "日本語", en: "English" };

/** The label of the language buttons: the client asks, the server answers (OPC 10000-4 §5.7.3). */
export const LOCALE_GROUP = "頼む言語";

export const START = { open: UA_TREE.nodeId, locale: "ja" as UaLocale };

export const TASKS = ["ahu1", "ahu4", "english"] as const;
export type Task = (typeof TASKS)[number];

export interface UaSim {
  open: string;
  locale: UaLocale;
  done: Task[];
}

const reached = (k: Task, open: string, locale: UaLocale): boolean =>
  k === "ahu1"
    ? open === AHU1_RA.nodeId
    : k === "ahu4"
      ? open === AHU4_RA.nodeId
      : locale === "en" && open === AHU1_RA.nodeId;

/** The scene from `open` and `locale` actions (read defensively). */
export function uaSim(actions: readonly Record<string, unknown>[]): UaSim {
  let { open, locale } = START;
  const done: Task[] = [];
  for (const a of actions) {
    if (a.action === "open" && typeof a.node === "string" && TREE_NODES.some((n) => n.nodeId === a.node))
      open = a.node;
    else if (a.action === "locale" && LOCALES.includes(a.locale as UaLocale)) locale = a.locale as UaLocale;
    else continue;
    for (const k of TASKS) if (!done.includes(k) && reached(k, open, locale)) done.push(k);
  }
  return { open, locale, done };
}

/** Labels of the three names on 触る (the first is the term, unnamed there). */
export const FIELD = {
  id: "読むときの指定",
  browse: "BrowseName",
  display: "DisplayName",
} as const;

const RA_JA = AHU1_RA.displayName.ja;
const SAME_DISPLAY = nodesByDisplayName(UA_TREE, RA_JA, "ja").length;
const SAME_BROWSE = nodesByBrowseName(UA_TREE, AHU1_RA.browseName).length;

export function taskText(k: Task): { title: string; done: string } {
  if (k === "ahu1")
    return {
      title: `空調機 AHU-1 の「${RA_JA}」を開く`,
      done: `名前が3つ並びました。${FIELD.id}は ${AHU1_RA.nodeId}、BrowseName は ${AHU1_RA.browseName}、DisplayName は「${RA_JA}」です。`,
    };
  if (k === "ahu4")
    return {
      title: `空調機 AHU-4 の「${AHU4_RA.displayName.ja}」を開く`,
      done: `BrowseName（${AHU4_RA.browseName}）と DisplayName（「${AHU4_RA.displayName.ja}」）は、AHU-1 の還気温度と同じです。${FIELD.id}は ${AHU4_RA.nodeId} で、識別子が文字ではなく数字です。`,
    };
  return {
    title: `AHU-1 の「${RA_JA}」を開いたまま、${LOCALE_GROUP}を ${LOCALE_LABEL.en} にする`,
    done: `つないだまま${LOCALE_GROUP}を変えると、DisplayName が「${AHU1_RA.displayName.en}」に変わりました。BrowseName と${FIELD.id}は、言語を変えても同じです。`,
  };
}

export const UA_DONE = `3つをためしました。この木には、DisplayName が「${RA_JA}」の項目が ${SAME_DISPLAY}つ、BrowseName が ${AHU1_RA.browseName} の項目も ${SAME_BROWSE}つありました。`;

/** 「ことば」 of 触る: [word, what it is]. */
export const UA_WORDS: readonly [string, string][] = [
  [
    "名前空間",
    `名前を分ける範囲です。URI（${UA_BLDG_URI} など）で表します。ns= の番号は、サーバーの名前空間の一覧の中の位置です（先頭が 0）。`,
  ],
  [
    "BrowseName",
    "木をたどるときに使う名前です。名前空間の番号と名前を「2:RA-T」のように組で書きます。この 2 も ns= と同じ一覧の位置なので、サーバーの更新で番号が変わることがあります。",
  ],
  [
    "DisplayName",
    "画面に出す名前です。サーバーは言語ごとに用意でき、つなぐ側が頼んだ言語で返します。頼んだ言語がなければ、サーバーが決めた言語で返します。",
  ],
  [
    FIELD.id,
    "ゲートウェイが値を読むときに、サーバーへ渡す指定です。ns= の番号と識別子（s= の文字か i= の数字）の組で書きます。識別子の種類は、サーバーの作り手が決めます。",
  ],
];

export const PREMISE = `問いの更新をする前の、OPC UA のサーバー（${UA_ENDPOINT}）の木です。AHU-1 と AHU-4 の点が、名前空間 ${BLDG_INDEX}（${UA_BLDG_URI}）にあります。`;

/** The three names of a node, in the locale the server answers in. */
export function namesOf(n: UaNode, locale: UaLocale): [string, string][] {
  const { ns, uri } = uriOf(n.nodeId);
  return [
    [FIELD.id, n.nodeId],
    [`名前空間 ${ns}`, uri],
    [FIELD.browse, n.browseName],
    [FIELD.display, n.displayName[locale]],
  ];
}

// ---------------------------------------------------------------- 確認

/** The 確認's tree (one line per path), as the stage shows it. */
export const CHECK_PATHS: readonly string[] = [
  `Objects › ${UA_TREE.children?.[0]?.displayName.ja} › ${AHU1_RA.displayName.ja}`,
  `Objects › ${UA_TREE.children?.[1]?.displayName.ja} › ${AHU4_RA.displayName.ja}`,
];

// ---------------------------------------------------------------- sheet

export const tableLines = (table: readonly string[]) => table.join(" ／ ");

export function uaSheetStage(v: UaVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）:",
      "",
      `- AHU-1 の還気温度: 更新前は ${PREDICT_POINT} で読んでいた。サーバーのソフトを更新し、ゲートウェイがつなぎ直した`,
      `- 名前空間の一覧（更新前、先頭が 0）: ${tableLines(UA_TABLE_BEFORE)}`,
      `- 名前空間の一覧（更新後、先頭が 0）: ${tableLines(v.after)}`,
      `- 図の下の文: 「s=AHU-1.RA-T と、その名前空間の URI（${UA_BLDG_URI}）は、更新の前後で同じ」`,
    ].join("\n");
  return [
    "画面の図（確認の上に出ます）:",
    "",
    `- サーバー ${UA_ENDPOINT} の木: ${CHECK_PATHS.join(" ／ ")}`,
  ].join("\n");
}

export function uaSheetTouch(): string {
  const shown = (n: UaNode) => `${"　".repeat(depthOf(n))}${n.displayName.ja}`;
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...UA_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${PREMISE}`,
    "",
    `画面の上: サーバーの木（${TREE_NODES.map(shown).join("・").replace(/　/g, "")}）。項目を押すと、その項目の${FIELD.id}・名前空間・BrowseName・DisplayName が出ます。${LOCALE_GROUP}（${LOCALES.map((l) => LOCALE_LABEL[l]).join("／")}）を選ぶボタンがあります。最初は Objects を開いた状態で、言語は${LOCALE_LABEL.ja}です。最初の状態は、どのためすことにも当たりません。`,
    "",
    "ためすこと（順はどれからでもかまいません）:",
    "",
    ...TASKS.map((k, i) => `${i + 1}. ${taskText(k).title}`),
    "",
    "ためしたあとに出る文（そのことをためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...TASKS.map((k, i) => `- ${i + 1} のあと: 「${taskText(k).done}」`),
    `- 3つを終えると: 「${UA_DONE}」`,
  ].join("\n");
}
