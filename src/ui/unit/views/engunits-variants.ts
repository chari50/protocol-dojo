import {
  cloudEnergy,
  forgotFactor,
  fToC,
  graphCelsius,
  POWER_UNITS,
  type PowerUnit,
  steadyEnergy,
  steadyRun,
  TEMP_UNITS,
  type TempUnit,
} from "../../../engine";

/**
 * Unit 4-7 「単位の取り違え」: the same values sent with another unit text. The 予想 asks what
 * a ℃ graph draws for a room temperature sent with unit degF / degC; 触る switches the unit of
 * AHU-1's return air temperature (BACnet device 1201, analog-input 3, as in 1-7・3-5) and of
 * PM-9's active power (the meter of 5-5, 192.0.2.39) and watches the cloud's graph and the
 * hour's energy. Every number comes from src/engine/engunits.ts.
 *
 * The scene's cloud is a premise stated on screen: a ℃ axis that converts degF values, and an
 * hour's energy taken as mean × hours for kW and as the values added up for kWh.
 *
 * Product facts (facility-point-gateway): points.csv's unit is free text sent unchanged as
 * json_v1's unit (config/models.py PointConfig.unit, mapping.py, output/json_v1.py); nothing
 * converts it. Kept to the words panel and the product card.
 */

/** A minus sign that reads as one in Japanese text (U+2212). */
export const fmt = (n: number): string => (n < 0 ? `−${String(-n)}` : String(n));
/** One decimal place, e.g. 21.5 / −5.8. */
export const fmt1 = (n: number): string => (n < 0 ? `−${(-n).toFixed(1)}` : n.toFixed(1));

const DEG: Record<TempUnit, string> = { degC: "℃", degF: "℉" };

// ---------------------------------------------------------------- 予想

export interface EngUnitsVariant {
  id: string;
  holdout?: boolean;
  /** The number the device sends. */
  value: number;
  /** What points.csv says. */
  unit: TempUnit;
  /** What the device really counts in. */
  device: TempUnit;
}

export const ENGUNITS_VARIANTS: readonly EngUnitsVariant[] = [
  { id: "4-7-a", value: 23, unit: "degF", device: "degC" },
  { id: "4-7-b", value: 77, unit: "degC", device: "degF" },
  { id: "4-7-h", holdout: true, value: 50, unit: "degF", device: "degC" },
];

const other = (u: TempUnit): TempUnit => (u === "degC" ? "degF" : "degC");

/** The ℃ the graph draws, its near misses, and the room's real temperature. */
export function predictNumbers(v: EngUnitsVariant) {
  return {
    right: graphCelsius(v.value, v.unit),
    /** Drawn as if the other unit had been written (the value as it is, or converted). */
    w1: graphCelsius(v.value, other(v.unit)),
    /** (value − 32) with ×5÷9 forgotten. */
    w2: forgotFactor(v.value),
    real: graphCelsius(v.value, v.device),
  };
}

export const PREDICT_TAIL = "℉ は米国製の機器などで使われます。";

export function engUnitsVars(v: EngUnitsVariant): Record<string, string> {
  const n = predictNumbers(v);
  const how =
    v.unit === "degF"
      ? `unit が degF なので、クラウドは ${v.value} を ℉ の数として読み、(${v.value} − 32) × 5 ÷ 9 = ${fmt(n.right)}℃ にして描きます。機器は ℃ の値を返すので、本当の室温は ${fmt(n.real)}℃ です。`
      : `unit が degC なので、クラウドは ${v.value} をそのまま ℃ として描きます。機器は ℉ の値を返すので、本当の室温は (${v.value} − 32) × 5 ÷ 9 = ${fmt(n.real)}℃ です。`;
  return {
    value: String(v.value),
    unit: v.unit,
    right: `${fmt(n.right)}℃`,
    w1: `${fmt(n.w1)}℃`,
    w2: `${fmt(n.w2)}℃`,
    answer: `${fmt(n.right)}℃ です。${how}${PREDICT_TAIL}`,
  };
}

export function predictFacts(v: EngUnitsVariant): string[] {
  return [
    `読む点: 会議室の室温。機器は ${DEG[v.device]} の値を返す`,
    `points.csv の unit: ${v.unit}（そのまま送られる）`,
    "クラウドのグラフ: 目盛りは ℃。unit が degF の値は (値 − 32) × 5 ÷ 9 で ℃ に直して描き、degC の値はそのまま描く",
  ];
}

// ---------------------------------------------------------------- 触る

export const AHU1 = {
  name: "空調機 AHU-1",
  device: 1201,
  object: "analog-input 3",
  point: "還気温度",
} as const;
export const PM9 = { name: "電力量計 PM-9", host: "192.0.2.39", point: "有効電力" } as const;

/** AHU-1's return air temperature, every 4 hours, as the device counts it (℃). */
export const RA_READINGS: readonly { time: string; value: number }[] = [
  { time: "00:00", value: 22.0 },
  { time: "04:00", value: 21.5 },
  { time: "08:00", value: 23.0 },
  { time: "12:00", value: 25.5 },
  { time: "16:00", value: 26.0 },
  { time: "20:00", value: 24.0 },
];

/** PM-9's active power read once a minute from 10:00 to 11:00: 40 kW, then 50 kW. */
export const KW_RUNS: readonly [number, number][] = [
  [40, 30],
  [50, 30],
];
export const KW_READINGS: readonly number[] = KW_RUNS.flatMap(([kw, n]) => steadyRun(kw, n));
export const KW_MINUTES = 1;

export type PointKey = "ra" | "kw";
export const POINTS: readonly PointKey[] = ["ra", "kw"];
export const POINT_LABEL: Record<PointKey, string> = { ra: "還気温度", kw: "有効電力" };
export const DEVICE_UNIT = { ra: "degC", kw: "kW" } as const;

/** What the ℃ graph draws for AHU-1's readings sent with `unit`. */
export function raGraph(unit: TempUnit): number[] {
  return RA_READINGS.map((r) => graphCelsius(r.value, unit));
}

const range = (xs: readonly number[]) => [Math.min(...xs), Math.max(...xs)] as const;

export function raRange(unit: TempUnit): string {
  const [lo, hi] = range(raGraph(unit));
  return `${fmt1(lo)}〜${fmt1(hi)}℃`;
}

/** The hour's energy the cloud shows for PM-9's readings sent with `unit`. */
export function kwHour(unit: PowerUnit): number {
  return cloudEnergy(KW_READINGS, unit, KW_MINUTES);
}

export function resultLine(point: PointKey, unit: string): string {
  if (point === "ra") return `グラフの線: ${raRange(unit as TempUnit)}（機器の値は ${raRange("degC")}）`;
  return `クラウドが出す 10:00〜11:00 の電力量: ${fmt(kwHour(unit as PowerUnit))} kWh`;
}

export function feedback(point: PointKey, unit: string): string {
  if (point === "ra")
    return unit === "degF"
      ? `unit が degF なので、クラウドは ℉ の数として ℃ に直しました。機器の値 ${raRange("degC").replace("℃", "")} が ${raRange("degF")} の線になり、値は同じでも、グラフでは 0℃ を下回りました。`
      : `unit が degC なので、機器の値のまま ${raRange("degC")} の線です。`;
  const mean = kwHour("kW");
  return unit === "kWh"
    ? `kWh の点として、${KW_READINGS.length}回の値を足し、${fmt(kwHour("kWh"))} kWh を出しました。kW の点として出した ${fmt(mean)} kWh の ${kwHour("kWh") / mean}倍です。`
    : `kW の点として、平均 ${fmt(mean)} kW × 1時間 = ${fmt(mean)} kWh を出しました。`;
}

export type TaskKey = "degf" | "kwh" | "back";
export const TASKS: readonly { key: TaskKey; label: string; doneText: string }[] = [
  { key: "degf", label: "還気温度を degF で送る", doneText: "値は同じでも、線が 0℃ の下に移りました。" },
  {
    key: "kwh",
    label: "有効電力を kWh で送る",
    doneText: `1時間の電力量が ${kwHour("kWh") / kwHour("kW")}倍になりました。`,
  },
  {
    key: "back",
    label: "2つの点を、機器の単位に戻す",
    doneText: "グラフの線も1時間の電力量も、元に戻りました。",
  },
];

export interface EngUnitsSim {
  point: PointKey;
  units: { ra: TempUnit; kw: PowerUnit };
  tasks: Record<TaskKey, boolean>;
  done: boolean;
}

export function engUnitsSim(actions: readonly Record<string, unknown>[]): EngUnitsSim {
  let point: PointKey = "ra";
  const units: EngUnitsSim["units"] = { ra: "degC", kw: "kW" };
  const tasks: Record<TaskKey, boolean> = { degf: false, kwh: false, back: false };
  for (const a of actions) {
    if (a.action === "point" && (a.to === "ra" || a.to === "kw")) point = a.to;
    else if (a.action === "unit") {
      if (a.point === "ra" && (TEMP_UNITS as readonly unknown[]).includes(a.to)) units.ra = a.to as TempUnit;
      if (a.point === "kw" && (POWER_UNITS as readonly unknown[]).includes(a.to))
        units.kw = a.to as PowerUnit;
    } else continue;
    if (units.ra === "degF") tasks.degf = true;
    if (units.kw === "kWh") tasks.kwh = true;
    if (tasks.degf && tasks.kwh && units.ra === DEVICE_UNIT.ra && units.kw === DEVICE_UNIT.kw)
      tasks.back = true;
  }
  return { point, units, tasks, done: Object.values(tasks).every(Boolean) };
}

export const UNIT_CHOICES: Record<PointKey, readonly string[]> = { ra: TEMP_UNITS, kw: POWER_UNITS };

export const ENGUNITS_WORDS: readonly [string, string][] = [
  [
    "℃ と ℉",
    `どちらも温度の単位です。℉ の数から 32 を引いて 5 ÷ 9 を掛けると ℃ になります（68℉ は ${fmt(fToC(68))}℃）。`,
  ],
  [
    "kW と kWh",
    `kW は、その時点の電力の大きさです。kWh は使った電力の量で、kW の値に、その電力が続いた時間（h）を掛けた量です（10 kW を2時間で ${fmt(steadyEnergy(10, 120))} kWh）。`,
  ],
  [
    "クラウドの作り",
    "この場面のクラウドは、℃ の目盛りのグラフを描き、unit が degF の値は ℃ に直します。kW の点は値の平均 × 時間で電力量を出します。kWh の点は「前の回からその回までに使った量」を送る点として扱い、届いた値を足します。電力量計の kWh には、数え始めからの合計を送る点もあり、その扱いは 4-8 で見ます。",
  ],
  [
    "facility-point-gateway",
    "points.csv の unit 列に書いた文字（degC・kW など）を、送るデータの unit にそのまま入れます。値を単位に合わせて直すことはしません。",
  ],
];

export const ENGUNITS_DONE =
  "機器の値は1つも変えていないのに、unit の文字を変えると、グラフの線と1時間の電力量が変わりました。";

// ---------------------------------------------------------------- figures

export const CHECK_FACTS: readonly string[] = [
  `読む点: ${PM9.name} の有効電力（kW）`,
  "読む間隔: 1分ごと（1日に1440回。この日は 1440回すべて読めた）",
  "出したいもの: その日の電力量（kWh）",
];

export function engUnitsSheetStage(v: EngUnitsVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return ["画面の図（問いの上に出ます）: 読む点", "", ...predictFacts(v).map((f) => `- ${f}`)].join("\n");
  return ["画面の図（確認の上に出ます）: 質問の点", "", ...CHECK_FACTS.map((f) => `- ${f}`)].join("\n");
}

export function engUnitsSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...ENGUNITS_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面の図: 見る点を2つから選ぶ。${AHU1.name}（BACnet の機器 ${AHU1.device}、${AHU1.object}）の${AHU1.point}。機器の値（℃）は ${RA_READINGS.map((r) => `${r.time} ${fmt1(r.value)}`).join("・")}。${PM9.name}（${PM9.host}）の${PM9.point}。10:00〜11:00 に1分ごとに読んだ ${KW_READINGS.length}回の値は、前半30回が 40、後半30回が 50（機器は kW の値を返す）。`,
    "",
    "操作: 見る点のボタン（還気温度・有効電力）と、points.csv の unit のボタン（還気温度は degC・degF、有効電力は kW・kWh）。はじめは degC と kW。",
    "",
    `ためすこと（${TASKS.length}つ）:`,
    "",
    ...TASKS.map((t, i) => `${i + 1}. ${t.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...POINTS.flatMap((p) =>
      UNIT_CHOICES[p].map((u) => `- ${POINT_LABEL[p]}を ${u} で: ${resultLine(p, u)}。「${feedback(p, u)}」`),
    ),
    ...TASKS.map((t) => `- ${t.label}: 「${t.doneText}」`),
    `- 全部終えると: 「${ENGUNITS_DONE}」`,
  ].join("\n");
}
