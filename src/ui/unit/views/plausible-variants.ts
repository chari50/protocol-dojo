import {
  arrivedCount,
  baselineMisreadCount,
  checkSeries,
  dropFlagged,
  everyRead,
  hhmm,
  type Suspect,
  scaledInt,
  uncertainCount,
  type ValueRules,
} from "../../../engine";

/**
 * Unit 5-7 「ありえない値と急な飛び」: facility-point-gateway's value checks (valid_min / valid_max /
 * max_step) mark a sample uncertain and still send it; the AI's design drops it. Every count comes
 * from src/engine/valuecheck.ts (the product's valuecheck.py).
 *
 * Points: AHU-1 (BACnet 1201) 還気温度 in the 予想 and 給気温度 in the 触る, with 3-5's range
 * 0〜50℃. The 確認 is an outdoor temperature read over Modbus as int16 × 0.1 (NUM-SCALE).
 */

const fmt = (v: number) => v.toFixed(1);

// ---------------------------------------------------------------- 予想

export interface PlausibleVariant {
  id: string;
  holdout?: boolean;
  /** Five reads, one a minute from 13:00. */
  values: readonly number[];
}

export const PREDICT_RULES: ValueRules = { validMin: 0, validMax: 50, maxStep: 2 };

export const PLAUSIBLE_VARIANTS: readonly PlausibleVariant[] = [
  { id: "5-7-a", values: [24.1, 24.2, 31.0, 24.3, 24.4] },
  { id: "5-7-b", values: [24.1, 24.2, 27.5, 27.6, 27.5] },
  { id: "5-7-h", holdout: true, values: [23.8, 23.9, 85.0, 24.0, 24.0] },
];

/** The clock time of read i (one a minute from 13:00). */
export const at = (i: number) => hhmm(13 * 60 + i);

function why(values: readonly number[], rules: ValueRules, i: number, s: Suspect): string {
  const v = values[i] as number;
  if (s === "out_of_range") {
    const below = rules.validMin !== undefined && rules.validMin !== null && v < rules.validMin;
    return below
      ? `${at(i)} の ${fmt(v)}℃ は valid_min ${rules.validMin} の外です`
      : `${at(i)} の ${fmt(v)}℃ は valid_max ${rules.validMax} の外です`;
  }
  const prev = values[i - 1] as number;
  return `${at(i)} の ${fmt(v)}℃ は、すぐ前の ${fmt(prev)}℃ との差 ${fmt(Math.abs(v - prev))}℃ が max_step を超えます`;
}

export function plausibleVars(v: PlausibleVariant): Record<string, string> {
  const right = uncertainCount(v.values, PREDICT_RULES);
  const flags = checkSeries(everyRead(v.values, 60), PREDICT_RULES);
  const reasons = flags.flatMap((s, i) => (s ? [why(v.values, PREDICT_RULES, i, s)] : []));
  return {
    right: String(right),
    w1: String(baselineMisreadCount(v.values, PREDICT_RULES)),
    w2: "0",
    answer: `${right}件です。${reasons.join("。")}。max_step は、印が付いたかどうかに関係なく、すぐ前に読んだ値と比べます。印の付いた回も、値はそのままで届きます。次の画面で、送らずに捨てる作りと比べましょう。`,
  };
}

export function predictLines(v: PlausibleVariant): string[] {
  return [
    "AHU-1 の還気温度を、facility-point-gateway で1分ごとに読む（どの回も返事は来た）",
    "points.csv の検査の列: valid_min 0・valid_max 50・max_step 2.0（stuck_after_s は空）",
    "max_step: すぐ前に読んだ値との差の上限。すぐ前の値は、印が付いた値でもそのまま比べる。最初の回は比べない",
    `読んだ値（℃）: ${v.values.map((x, i) => `${at(i)} ${fmt(x)}`).join("・")}`,
  ];
}

// ---------------------------------------------------------------- 触る

export const TOUCH_RULES: ValueRules = { validMin: 0, validMax: 50, maxStep: 3 };

export const SCENES = ["range", "jump"] as const;
export type Scene = (typeof SCENES)[number];
export const HOWS = ["drop", "mark"] as const;
export type How = (typeof HOWS)[number];

export const SCENE_VALUES: Readonly<Record<Scene, readonly number[]>> = {
  range: [16.2, 16.3, 16.1, 16.4, 85.0, 16.3, 16.2, 16.4, 16.3, 16.2],
  jump: [16.2, 16.3, 16.1, 16.4, 21.0, 21.3, 21.5, 21.6, 21.6, 21.7],
};

export const SCENE_LABEL: Readonly<Record<Scene, string>> = {
  range: "13:04 に 85.0℃",
  jump: "13:04 に弁が閉じる",
};

export const SCENE_TEXT: Readonly<Record<Scene, string>> = {
  range: "13:04 に1回だけ、ありえない 85.0℃ を読みます。",
  jump: "13:04 に冷水の弁がすばやく閉じ、給気温度が、外気の混ざった空気の温度に近づいて本当に上がります。",
};

export const HOW_LABEL: Readonly<Record<How, string>> = {
  drop: "捨てる",
  mark: "印を付けて送る",
};

/** What reaches the cloud: the value, or null when dropped, and whether it is marked uncertain. */
export interface Arrived {
  value: number | null;
  marked: boolean;
}

export function arrivedFor(scene: Scene, how: How): Arrived[] {
  const values = SCENE_VALUES[scene];
  const flags = checkSeries(everyRead(values, 60), TOUCH_RULES);
  const kept = dropFlagged(values, TOUCH_RULES);
  return values.map((v, i) =>
    how === "mark" ? { value: v, marked: flags[i] !== null } : { value: kept[i] ?? null, marked: false },
  );
}

export interface Counts {
  arrived: number;
  marked: number;
}

export function countsFor(scene: Scene, how: How): Counts {
  return {
    arrived: arrivedCount(SCENE_VALUES[scene], TOUCH_RULES, how),
    marked: how === "mark" ? uncertainCount(SCENE_VALUES[scene], TOUCH_RULES) : 0,
  };
}

const flaggedAt = (scene: Scene) =>
  checkSeries(everyRead(SCENE_VALUES[scene], 60), TOUCH_RULES).flatMap((s, i) => (s ? [i] : []));

/** The sentence for one scene × handling (engine numbers only). */
export function plausibleNote(scene: Scene, how: How): string {
  const values = SCENE_VALUES[scene];
  const idx = flaggedAt(scene);
  const c = countsFor(scene, how);
  const list = idx.map((i) => `${at(i)} の ${fmt(values[i] as number)}℃`).join("と、");
  if (scene === "range" && how === "drop")
    return `${list} が届かず、${c.arrived}件になりました。元に戻った回も、製品と同じく、すぐ前に読んだ 85.0℃ と比べるので捨てられます。クラウドの線はつながり、何があったかは分かりません。`;
  if (scene === "range")
    return `${c.arrived}件とも届き、${list} に uncertain の印が付きました。グラフでは、印の回を線から外して描くこともできます。センサーに何かあった時刻が残ります。`;
  if (how === "drop")
    return `本当に上がった ${list} が届かず、${c.arrived}件になりました。クラウドでは、上がったのが ${at((idx[0] ?? 0) + 1)} に見えます。`;
  return `${list} に uncertain の印が付いて届きました。本当に起きた変化でも、検査は印を付けます。値が残っているので、人があとで確かめられます。`;
}

export interface PlausibleTouch {
  scene: Scene;
  how: How;
  done: string[];
  all: boolean;
}

export const TASK_COUNT = SCENES.length * HOWS.length;

export function plausibleTouch(actions: readonly Record<string, unknown>[]): PlausibleTouch {
  let scene: Scene = "range";
  let how: How | null = null;
  const done: string[] = [];
  for (const a of actions) {
    if (a.action === "scene" && (SCENES as readonly unknown[]).includes(a.scene)) scene = a.scene as Scene;
    else if (a.action === "how" && (HOWS as readonly unknown[]).includes(a.how)) how = a.how as How;
    else continue;
    if (how && !done.includes(`${scene}-${how}`)) done.push(`${scene}-${how}`);
  }
  return { scene, how: how ?? "drop", done, all: done.length === TASK_COUNT };
}

/** Whether the learner has picked a handling yet (the graph waits for it). */
export const picked = (actions: readonly Record<string, unknown>[]) =>
  actions.some((a) => a.action === "how");

export const PLAUSIBLE_WORDS: readonly [string, string][] = [
  [
    "valid_min・valid_max",
    "points.csv の列です。ありうる値（センサーが測れる範囲や、設備で起こりうる範囲）の下限と上限を、倍率をかけたあとの単位で書きます。外の値は、quality を good から uncertain に下げて送ります（3-5）。",
  ],
  [
    "max_step",
    "points.csv の列です。すぐ前に読んだ値との差がこれを超えたら、quality を uncertain に下げて送ります。すぐ前の値は、印が付いた値でもそのまま比べます。最初の回は比べません。",
  ],
  ["捨てる（AI の案）", "製品と同じ検査で印が付く回を、ゲートウェイから送りません。"],
  [
    "印を付けて送る（この製品）",
    "検査に通らなかった回も、値はそのままに、quality を uncertain にして送ります。",
  ],
];

export const PLAUSIBLE_PREMISE = `問いとは別の点です。AHU-1 の給気温度を1分ごとに読みます。points.csv は valid_min ${TOUCH_RULES.validMin}・valid_max ${TOUCH_RULES.validMax}・max_step ${fmt(TOUCH_RULES.maxStep as number)} です。`;

export const PLAUSIBLE_DONE = `${TASK_COUNT}つをためしました。扱いによって、クラウドに届く件数と印が変わりました。`;

export const PLAUSIBLE_PRODUCT =
  "facility-point-gateway は、valid_min・valid_max・max_step・stuck_after_s の検査に通らなかった回も送り、quality を good から uncertain に下げるだけで、value は読んだ値のままにします。印の付いた点は、すべての検査に通る回が来るまで、状態の画面と /metrics に異常の疑いとして出ます。検査は値が読めた回だけで、読めなかった回（comm_error）は調べません。";

// ---------------------------------------------------------------- 確認

/** The 確認's outdoor temperature: int16 × 0.1; the device puts 32767 in when the sensor is off. */
export const CHECK_ERROR_REGISTER = 32767;
export const CHECK_ERROR_VALUE = scaledInt(CHECK_ERROR_REGISTER, "int16", 0.1);
export const CHECK_LINES: readonly string[] = [
  "外気温度のレジスタ: int16・×0.1（ふだんは 124 → 12.4℃ など）",
  `センサーの線が外れたとき: ${CHECK_ERROR_REGISTER}（この機器が決めた異常の印の値。int16 で入る最大の数）`,
];

// ---------------------------------------------------------------- sheet

export function plausibleSheetStage(v: PlausibleVariant, step: "predict" | "check"): string {
  const lines = step === "predict" ? predictLines(v) : CHECK_LINES;
  return [
    `画面の図（${step === "predict" ? "問い" : "確認"}の上に出ます）:`,
    "",
    ...lines.map((l) => `- ${l}`),
  ].join("\n");
}

export function plausibleSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...PLAUSIBLE_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${PLAUSIBLE_PREMISE}`,
    ...SCENES.map(
      (s) => `- 「${SCENE_LABEL[s]}」: ${SCENE_TEXT[s]}読んだ値（℃）: ${SCENE_VALUES[s].map(fmt).join("・")}`,
    ),
    "",
    `ボタン: 場面 ${SCENES.map((s) => `「${SCENE_LABEL[s]}」`).join("・")}、扱い ${HOWS.map((h) => `「${HOW_LABEL[h]}」`).join("・")}。扱いを選ぶと、13:00〜13:09 のクラウドのグラフと、「届いた件数」「uncertain の件数」が出ます。`,
    "",
    `ためすこと: 2つの場面それぞれで、2つの扱いをためす（${TASK_COUNT}つ）。`,
    "",
    "ためしたあとに出る文（そのボタンを押すまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...SCENES.flatMap((s) =>
      HOWS.map((h) => {
        const c = countsFor(s, h);
        return `- 「${SCENE_LABEL[s]}」「${HOW_LABEL[h]}」: 届いた件数 ${c.arrived}・uncertain の件数 ${c.marked}。下に「${plausibleNote(s, h)}」`;
      }),
    ),
    `- ${TASK_COUNT}つためすと: 「${PLAUSIBLE_DONE}」`,
  ].join("\n");
}

export { fmt as fmtC };
