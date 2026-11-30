import {
  type Fault,
  hiddenFailures,
  isoWithOffset,
  localClock,
  type SendMode,
  type SentItem,
  sendSeries,
} from "../../../engine";

/**
 * Unit 5-1 「値・品質・時刻の3点セット」: a chiller's controller answers over OPC UA and the
 * gateway reads one temperature every minute. The learner cuts the sensor wire (区間A) or
 * the line to the gateway (区間B) and switches how failed reads are sent: the previous value
 * with no quality, or value null with a quality. Every item sent comes from
 * src/engine/quality.ts; only the inputs are written here.
 */

export interface QualityVariantInput {
  id: string;
  holdout?: boolean;
  /** The point, as the learner reads it. */
  point: string;
  pointId: string;
  unit: string;
  unitLabel: string;
  /** The true values, one per minute. */
  values: readonly number[];
  /** Reads from this index on happen under the fault. */
  faultFrom: number;
  /** When the first read happens (UTC ms) and the site's UTC offset. */
  startAt: number;
  offsetMin: number;
}

export const QUALITY_VARIANT_INPUTS: readonly QualityVariantInput[] = [
  {
    id: "5-1-a",
    point: "冷水出口温度",
    pointId: "R-1.CHW-OUT-T",
    unit: "degC",
    unitLabel: "℃",
    values: [7.2, 7.3, 7.3, 7.4, 7.5, 7.5, 7.6, 7.6],
    faultFrom: 4,
    startAt: Date.UTC(2026, 10, 30, 1, 0, 0),
    offsetMin: 540,
  },
  {
    id: "5-1-b",
    point: "冷却水入口温度",
    pointId: "R-1.CDW-IN-T",
    unit: "degC",
    unitLabel: "℃",
    values: [31.8, 31.9, 32.0, 32.0, 32.1, 32.2, 32.2, 32.3],
    faultFrom: 5,
    startAt: Date.UTC(2026, 10, 30, 5, 30, 0),
    offsetMin: 540,
  },
  {
    id: "5-1-h",
    holdout: true,
    point: "冷水入口温度",
    pointId: "R-1.CHW-IN-T",
    unit: "degC",
    unitLabel: "℃",
    values: [12.1, 12.0, 12.0, 11.9, 11.9, 11.8, 11.8, 11.7],
    faultFrom: 3,
    startAt: Date.UTC(2026, 11, 1, 0, 15, 0),
    offsetMin: 540,
  },
];

export interface QualityVariant extends QualityVariantInput {
  /** Minutes the fault lasts in the run. */
  down: number;
  /** The last value read before the fault. */
  lastGood: number;
}

export const QUALITY_VARIANTS: readonly QualityVariant[] = QUALITY_VARIANT_INPUTS.map((v) => {
  const before = sendSeries(v.values, v.faultFrom, "none", "fill")[v.faultFrom - 1];
  return { ...v, down: v.values.length - v.faultFrom, lastGood: before?.value ?? Number.NaN };
});

export const qualityVars = (v: QualityVariant): Record<string, string> => ({
  point: v.point,
  down: String(v.down),
  unit: v.unitLabel,
});

/** Read times on screen: 10:00, 10:01, ... */
export const readTimes = (v: QualityVariant): string[] =>
  v.values.map((_, i) => localClock(v.startAt + i * 60_000, v.offsetMin));

export const readIso = (v: QualityVariant, i: number): string =>
  isoWithOffset(v.startAt + i * 60_000, v.offsetMin);

/** What reaches the cloud for the current switches. */
export const sentFor = (v: QualityVariant, fault: Fault, mode: SendMode): SentItem[] =>
  sendSeries(v.values, v.faultFrom, fault, mode);

export const FAULT_LABEL: Record<Fault, string> = {
  none: "正常",
  sensor: "センサーの配線を切る",
  comm: "制御盤との通信を切る",
};

export const MODE_LABEL: Record<SendMode, string> = {
  fill: "前回の値で埋める",
  quality: "品質を付ける",
};

/** The last item sent, as the learner's payload (point_id・value・unit・quality・gateway_ts). */
export function lastItemJson(v: QualityVariant, fault: Fault, mode: SendMode): string {
  const items = sentFor(v, fault, mode);
  const i = items.length - 1;
  const it = items[i] as SentItem;
  return JSON.stringify(
    {
      point_id: v.pointId,
      value: it.value,
      unit: v.unit,
      ...(it.quality ? { quality: it.quality } : {}),
      gateway_ts: readIso(v, i),
    },
    null,
    2,
  );
}

/** The things to try in 触る, in order. */
export const TASKS = ["comm_fill", "comm_quality", "sensor_quality"] as const;
export type Task = (typeof TASKS)[number];

const TASK_STATE: Record<Task, { fault: Fault; mode: SendMode }> = {
  comm_fill: { fault: "comm", mode: "fill" },
  comm_quality: { fault: "comm", mode: "quality" },
  sensor_quality: { fault: "sensor", mode: "quality" },
};

export interface QualityProgress {
  fault: Fault;
  mode: SendMode;
  reached: number;
  done: boolean;
}

const isFault = (x: unknown): x is Fault => x === "none" || x === "sensor" || x === "comm";
const isMode = (x: unknown): x is SendMode => x === "fill" || x === "quality";

/** The switches and the tasks done, from the `fault` and `mode` actions (read defensively). */
export function qualityProgress(actions: readonly Record<string, unknown>[]): QualityProgress {
  let fault: Fault = "none";
  let mode: SendMode = "fill";
  let reached = 0;
  for (const a of actions) {
    if (a.action === "fault" && isFault(a.fault)) fault = a.fault;
    else if (a.action === "mode" && isMode(a.mode)) mode = a.mode;
    else continue;
    const t = TASKS[reached];
    if (t && TASK_STATE[t].fault === fault && TASK_STATE[t].mode === mode) reached += 1;
  }
  return { fault, mode, reached, done: reached >= TASKS.length };
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const QUALITY_WORDS: readonly [string, string][] = [
  [
    "品質（quality）",
    "値と一緒に送る、その値を使ってよいかの印です。この製品の送る形では good・uncertain・bad・comm_error の4つです。",
  ],
  ["good", "読めて、そのまま使ってよい値です。"],
  ["uncertain", "値は来たが、確かさが落ちている値です（OPC UA の Uncertain）。"],
  ["comm_error", "返事が来ず、読めなかった回です。"],
  ["bad", "返事は来たが、機器が「この値は使えない」と知らせた回です。"],
  ["null", "値がないことを表す JSON の書き方です。0 とは違います。"],
];

/** A task of 触る: its title, and the sentence shown once it is done. */
export function taskText(t: Task, v: QualityVariant): { title: string; done: string } {
  if (t === "comm_fill")
    return {
      title: `${FAULT_LABEL.comm}（送り方: ${MODE_LABEL.fill}）`,
      done: `切れていた ${hiddenFailures(v.values, v.faultFrom, "comm", "fill")} 回とも、前回の ${v.lastGood}${v.unitLabel} が届きました。グラフは平らに続き、読めていないことが分かりません。`,
    };
  if (t === "comm_quality")
    return {
      title: `送り方を「${MODE_LABEL.quality}」に切り替える`,
      done: "読めなかった回は value が null、quality が comm_error で届きました。このグラフは null を切れ目として描くので、切れ目ができ、通信が切れていたと分かります。",
    };
  return {
    title: `${FAULT_LABEL.sensor}（送り方: ${MODE_LABEL.quality}）`,
    done: "この制御盤は、センサーの断線を OPC UA の StatusCode（Bad）で知らせる作りです。ゲートウェイは value を null、quality を bad にして送ります。断線しても Good のまま振り切れた値（−50℃ など）を返す機器や、Modbus のように品質の欄がない読み方もあります。",
  };
}

/** Shown when the three tasks are done. */
export const QUALITY_DONE =
  "値に品質（quality）を添えると、読めた値・通信が切れた回・機器が異常を知らせた回を、クラウドで見分けられます。時刻（gateway_ts）は次の単元で確かめます。";

/** Under the JSON: a reminder of 1-8 for newcomers, and what gateway_ts holds here. */
export const JSON_RECALL =
  "1-8 で組んだ送るデータ（point_id・value・unit・gateway_ts）に、quality を足した形です。gateway_ts は、読みに行った時刻です。";

/** The graph as one sentence (its accessible name, and the question sheet). */
export function graphText(v: QualityVariant, items: readonly SentItem[]): string {
  const t = readTimes(v);
  const parts = items.map(
    (s, i) =>
      `${t[i]} ${s.value === null ? "値なし" : `${s.value}${v.unitLabel}`}${s.quality ? `（${s.quality}）` : ""}`,
  );
  return `クラウドのグラフ: ${parts.join("、")}`;
}

/**
 * The 触る screen as text for `npm run sheet`: ことば, the switches, the tasks and the
 * sentence each shows once done, and the sentence at the end.
 */
export function qualitySheetTouch(v: QualityVariant): string {
  const t = readTimes(v);
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...QUALITY_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: 冷凍機 R-1 の制御盤から、ゲートウェイが OPC UA で${v.point}を1分ごとに読み、クラウドのグラフに出します（${t[0]}〜${t.at(-1)}）。故障は ${t[v.faultFrom]} から起きます。`,
    `ボタン: 故障（${Object.values(FAULT_LABEL).join("・")}）、送り方（${Object.values(MODE_LABEL).join("・")}）。最初は「正常」「前回の値で埋める」です。下に、グラフと、最後に送った1件の JSON が出ます。`,
    "",
    "最初の画面の「最後に送った1件」:",
    "",
    "```json",
    lastItemJson(v, "none", "fill"),
    "```",
    "",
    `JSON の下の一言: 「${JSON_RECALL}」`,
    "",
    "ためすこと（この順に数えます）:",
    "",
    ...TASKS.map((k, i) => `${i + 1}. ${taskText(k, v).title}`),
    "",
    "ためしたあとに出る文（その手順をためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...TASKS.flatMap((k, i) => {
      const st = TASK_STATE[k];
      return [
        `${i + 1}. 「${taskText(k, v).done}」 このときの「最後に送った1件」:`,
        "",
        "```json",
        lastItemJson(v, st.fault, st.mode),
        "```",
        "",
      ];
    }),
    `3つとも終えると: 「${QUALITY_DONE}」`,
  ].join("\n");
}
