import { hhmm, type LineCut, qualityAfterCut, qualityCounts, type SentRead, staleRun } from "../../../engine";

/**
 * Unit 5-4 「どこで切れたかと届く値」: a panel (DDC-6) collects a room temperature over its own line
 * and answers the gateway from its register. Cut the LAN to the gateway and the read fails
 * (comm_error); cut the line behind the panel and the panel keeps answering with the last value it
 * collected, so the item arrives as good with a new gateway_ts. Every item comes from
 * src/engine/valuecheck.ts (facility-point-gateway's mapping.py and valuecheck.py).
 *
 * DDC-6 (192.0.2.116) and its indoor units are this unit's own (L-035・L-063); the 確認 uses
 * AHU-1 (BACnet 1201, 192.0.2.21) read directly. Names are on the screen only (L-091).
 */

export const PANEL = { name: "制御盤 DDC-6", short: "DDC-6", host: "192.0.2.116" } as const;

/** 触る: the room temperature every 5 minutes from 10:00; the line drops after the 10:05 read. */
export const ROOM = [24.0, 24.1, 24.3, 24.2, 24.4, 24.5, 24.4, 24.6] as const;
export const CUT_FROM = 2;
export const INTERVAL_S = 300;
export const START_MIN = 10 * 60;
export const STUCK_S = 1200;

const fmt = (v: number) => v.toFixed(1);
export const timeOf = (i: number) => hhmm(START_MIN + (i * INTERVAL_S) / 60);
export const HELD = ROOM[CUT_FROM - 1] as number;

export type Stuck = number | null;

export function runFor(cut: LineCut, stuck: Stuck): SentRead[] {
  return staleRun(ROOM, CUT_FROM, cut, INTERVAL_S, stuck);
}

export const CUT_LABEL: Readonly<Record<LineCut, string>> = {
  none: "つないだまま",
  gw: "LAN を切る",
  behind: "通信線を切る",
};

export const STUCK_LABEL = (s: Stuck) => (s === null ? "stuck_after_s 空" : `stuck_after_s ${s}`);

/** The three things to try. */
export const TASKS = [
  { id: "gw", title: "ゲートウェイと制御盤の間の LAN を切る" },
  { id: "behind", title: "制御盤と室内機の間の通信線を切る（stuck_after_s は空）" },
  { id: "stuck", title: `stuck_after_s を ${STUCK_S} にして、通信線を切る` },
] as const;
export type TaskId = (typeof TASKS)[number]["id"];

export interface StaleTouch {
  cut: LineCut;
  stuck: Stuck;
  done: TaskId[];
  all: boolean;
}

const CUT_KEYS: readonly LineCut[] = ["none", "gw", "behind"];

export function taskOf(cut: LineCut, stuck: Stuck): TaskId | null {
  if (cut === "gw") return "gw";
  if (cut === "behind") return stuck === null ? "behind" : "stuck";
  return null;
}

export function staleTouch(actions: readonly Record<string, unknown>[]): StaleTouch {
  let cut: LineCut = "none";
  let stuck: Stuck = null;
  const done: TaskId[] = [];
  for (const a of actions) {
    if (a.action === "cut" && (CUT_KEYS as readonly unknown[]).includes(a.cut)) cut = a.cut as LineCut;
    else if (a.action === "stuck" && typeof a.on === "boolean") stuck = a.on ? STUCK_S : null;
    else continue;
    const t = taskOf(cut, stuck);
    if (t && !done.includes(t)) done.push(t);
  }
  return { cut, stuck, done, all: done.length === TASKS.length };
}

/** The sentence under the table for the current switches (engine numbers only). */
export function staleNote(cut: LineCut, stuck: Stuck): string {
  const run = runFor(cut, stuck);
  const after = run.length - CUT_FROM;
  const c = qualityCounts(run, CUT_FROM);
  const from = timeOf(CUT_FROM);
  if (cut === "none")
    return `つないだままです。室温は ${fmt(Math.min(...ROOM))}〜${fmt(Math.max(...ROOM))}℃ で少しずつ動き、${run.length}件とも quality は good です。`;
  if (cut === "gw")
    return `${from} から、ゲートウェイは制御盤から返事を受け取れず、${c.comm_error}件とも value は null、quality は comm_error です。gateway_ts は読みに行った時刻で、5分ごとに進みます。${stuck === null ? "" : "読めなかった回は、同じ値の検査をしません。"}`;
  if (stuck === null)
    return `制御盤は、${timeOf(CUT_FROM - 1)} に集めた ${fmt(HELD)}℃ で答え続けます。読み取りは成功するので、${from} からの${after}件とも quality は good で、gateway_ts も5分ごとに進みます。届く1件の形は、${timeOf(CUT_FROM - 1)} までと同じです。`;
  const first = run.findIndex((r) => r.quality === "uncertain");
  return `${fmt(HELD)}℃ が ${stuck}秒（${stuck / 60}分）続いた ${timeOf(first)} から、quality が uncertain になりました。${from}〜${timeOf(first - 1)} の${c.good}件は good のままです。`;
}

/** 「ことば」 of 触る. */
export const STALE_WORDS: readonly [string, string][] = [
  [
    PANEL.name,
    "3階の室内機の室温を、自分の通信線で集め、手元のレジスタに置いています。ゲートウェイの要求には、そのレジスタの値で答えます。",
  ],
  [
    "Modbus の返事",
    "レジスタの値だけが入り、値の良し悪しの印は入りません。facility-point-gateway は、返事が来て値が読めた回の quality を good にします（points.csv の検査の列が空のとき）。制御盤が例外の返事（その先の機器が答えない、など）を返す作りなら、読み取りの失敗として comm_error になります。",
  ],
  ["gateway_ts", "ゲートウェイが読んだ（読みに行った）時刻です（5-2）。"],
  [
    "stuck_after_s",
    `points.csv の列です。まったく同じ値がこの秒数以上（ちょうどでも）続いたら、quality を good から uncertain に下げて送ります。空なら調べません。ふだん同じ値が続く最も長い時間より長くします。この画面では ${STUCK_S} 秒にしていますが、0.5℃刻みで返す室温などは20分以上同じ値が続くこともあるので、実際はもっと長くします。`,
  ],
];

export const STALE_PREMISE = `ゲートウェイが ${PANEL.short} から3階の室温を5分ごとに読みます。${timeOf(CUT_FROM - 1)} に読んだあと、上のボタンで選んだ所が切れます。表は、クラウドに届いた1件ずつです。`;

export const STALE_DONE = `${TASKS.length}つをためしました。どこで切れたかで、届く1件が変わりました。`;

export const STALE_PRODUCT =
  "facility-point-gateway は、読めなかった回を value が null・quality が comm_error の1件にして送ります（send_comm_error_quality、既定で有効）。stuck_after_s を書いた点は、まったく同じ値が続くと uncertain に下げ、異常の疑いの点として状態の画面にも出します。制御盤のさらに先の通信が切れたかは、ゲートウェイからは見えないので、制御盤が通信の状態を点として出していれば、それも読みます。";

// ---------------------------------------------------------------- 予想

export interface StaleVariant {
  id: string;
  holdout?: boolean;
  floor: string;
  cut: Exclude<LineCut, "none">;
}

export const STALE_VARIANTS: readonly StaleVariant[] = [
  { id: "5-4-a", floor: "3階", cut: "behind" },
  { id: "5-4-b", floor: "3階", cut: "gw" },
  { id: "5-4-h", holdout: true, floor: "2階", cut: "behind" },
];

const WHERE: Readonly<Record<Exclude<LineCut, "none">, string>> = {
  gw: "ゲートウェイと制御盤の間の LAN",
  behind: "制御盤と室内機の間の通信線",
};

export function staleVars(v: StaleVariant): Record<string, string> {
  const right = qualityAfterCut(v.cut);
  const other = qualityAfterCut(v.cut === "gw" ? "behind" : "gw");
  return {
    where: WHERE[v.cut],
    right,
    w1: other,
    w2: "bad",
    answer:
      v.cut === "behind"
        ? `${right} です。この ${PANEL.short} は、室内機との線が切れても、手元のレジスタに残った最後の値で答えます。ゲートウェイの読み取りは成功するので、quality は ${right} で、gateway_ts も読んだ時刻で進みます。次の画面で、2か所を切って見比べましょう。`
        : `${right} です。ゲートウェイは制御盤から返事を受け取れず、value を null、quality を ${right} にして送ります（2-6）。次の画面で、制御盤の先が切れたときと見比べましょう。`,
  };
}

export function predictLines(v: StaleVariant): string[] {
  return [
    `${v.floor}の室内機 ─ 通信線 ─ ${PANEL.name} ─ LAN（Modbus-TCP）─ ゲートウェイ ─ クラウド`,
    "制御盤は、室内機の室温を通信線で集めて手元のレジスタに置き、ゲートウェイの要求には、そのレジスタの値で答える",
    `ゲートウェイは、${v.floor}の室温を5分ごとに読む。points.csv の検査の列（valid_min・valid_max・stuck_after_s など）は空、設定は既定のまま`,
    `切れた所: ${WHERE[v.cut]}`,
  ];
}

// ---------------------------------------------------------------- 確認

export const CHECK_LINES: readonly string[] = [
  "AHU-1（BACnet）─ LAN ─ ゲートウェイ ─ クラウド",
  "LAN が抜けると、その間の読み取りは返事が来ない",
];

// ---------------------------------------------------------------- sheet

export function staleSheetStage(v: StaleVariant, step: "predict" | "check"): string {
  const lines = step === "predict" ? predictLines(v) : CHECK_LINES;
  return [
    `画面の図（${step === "predict" ? "問い" : "確認"}の上に出ます）:`,
    "",
    ...lines.map((l) => `- ${l}`),
  ].join("\n");
}

export function rowText(r: SentRead, i: number): string {
  return `${timeOf(i)}　value ${r.value === null ? "null" : fmt(r.value)}　quality ${r.quality}`;
}

export function staleSheetTouch(): string {
  const combos: [LineCut, Stuck][] = [
    ["gw", null],
    ["behind", null],
    ["behind", STUCK_S],
  ];
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...STALE_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${STALE_PREMISE}`,
    "",
    `ボタン: 切る所 ${(["none", "gw", "behind"] as const).map((c) => `「${CUT_LABEL[c]}」`).join("・")}、同じ値の検査 「${STUCK_LABEL(null)}」・「${STUCK_LABEL(STUCK_S)}」。押すと、10:00〜10:35 の8件（gateway_ts・value・quality）の表と、${timeOf(CUT_FROM)} からの件数が出ます。`,
    "",
    `つないだままの表: ${runFor("none", null)
      .map((r, i) => rowText(r, i))
      .join(" / ")}`,
    "",
    "ためすこと:",
    ...TASKS.map((t, i) => `${i + 1}. ${t.title}`),
    "",
    "ためしたあとに出る表と文（そのボタンを押すまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...combos.map(([c, s]) => {
      const run = runFor(c, s);
      return `- 「${CUT_LABEL[c]}」「${STUCK_LABEL(s)}」: ${run
        .slice(CUT_FROM)
        .map((r, j) => rowText(r, j + CUT_FROM))
        .join(" / ")}。下に「${staleNote(c, s)}」`;
    }),
    `- 3つためすと: 「${STALE_DONE}」`,
  ].join("\n");
}

export { fmt as fmtC };
