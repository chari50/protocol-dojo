import { agreesAt, type ModbusDeviceMap, matchesMeter, readAt } from "../../../engine";

/**
 * Unit 3-5 「表と現物が食い違ったら」: a register list that is one row behind the device.
 * The learner reads each listed point, measures it with a handheld meter, decides whether the
 * two agree, and reads the neighbouring addresses of a point that does not. Values, replies
 * and agreement come from src/engine/verify.ts (modbusRead of 3-2, matchesMeter of 4-2).
 *
 * Devices are this unit's own (L-035・L-063): AHU-8 (192.0.2.121, the 触る) and AHU-9 (the
 * 予想). The 確認 uses AHU-1 as BACnet device 1201 with 1-7's objects (analog-input 3 還気温度,
 * analog-input 4 給気温度). Addresses are 0-based as in points.csv; values are after the scale.
 * Tolerances are 4-2's (±0.5℃, ±3%).
 */

export interface Spot {
  point: string;
  value: number;
  unit: string;
}

/** A device's holding registers by 0-based address, with what each one is. */
const mapOf = (spots: Readonly<Record<number, Spot>>): ModbusDeviceMap => ({
  holding_register: Object.fromEntries(Object.entries(spots).map(([a, s]) => [Number(a) + 1, s.value])),
});

// ---------------------------------------------------------------- 予想 (AHU-9)

export const ASK_DEVICE = { name: "空調機 AHU-9", short: "AHU-9" } as const;
export const ASK_SPOTS: Readonly<Record<number, Spot>> = {
  0: { point: "還気温度", value: 23.1, unit: "℃" },
  1: { point: "給気温度", value: 15.8, unit: "℃" },
  2: { point: "外気温度", value: 7.9, unit: "℃" },
  3: { point: "還気湿度", value: 41, unit: "%" },
};
export const ASK_MAP = mapOf(ASK_SPOTS);
export const ASK_LAST = Math.max(...Object.keys(ASK_SPOTS).map(Number));

export interface VerifyVariant {
  id: string;
  holdout?: boolean;
  point: string;
  /** Where the register list puts the point. */
  doc: number;
  /** Where the device has it. */
  real: number;
}

export const VERIFY_VARIANTS: readonly VerifyVariant[] = [
  { id: "3-5-a", point: "給気温度", doc: 2, real: 1 },
  { id: "3-5-b", point: "還気湿度", doc: 4, real: 3 },
  { id: "3-5-h", holdout: true, point: "還気温度", doc: 1, real: 0 },
];

/** The three outcomes the 予想 offers. */
export const OUTCOMES = {
  value: "別の点の値が届く",
  exception: "例外の返事が届く",
  zero: "値 0 が届く",
} as const;

/** What reading the listed address gives (engine). */
export const askReply = (v: VerifyVariant) => readAt(ASK_MAP, v.doc);

export function verifyVars(v: VerifyVariant): Record<string, string> {
  const r = askReply(v);
  const right = r.kind === "value" ? OUTCOMES.value : OUTCOMES.exception;
  const wrong = r.kind === "value" ? OUTCOMES.exception : OUTCOMES.value;
  const at = ASK_SPOTS[v.doc];
  return {
    point: v.point,
    wrong1: wrong,
    right,
    wrong2: OUTCOMES.zero,
    answer:
      r.kind === "value" && at
        ? `別の点の値が届きます。番地 ${v.doc} には${at.point}があり、機器は例外を出さずに、その値 ${at.value}${at.unit} を返します。届いた値だけを見ても、ずれていることは分かりません。`
        : `例外の返事が届きます。${ASK_DEVICE.short} の点は番地 ${ASK_LAST} までで、番地 ${v.doc} には何もないので、機器は例外 02 を返します。`,
  };
}

export function verifySheetStage(v: VerifyVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      `画面の図（問いの上に出ます）: ${ASK_DEVICE.name} の資料と機器`,
      "",
      ...predictFacts(v).map((f) => `- ${f}`),
    ].join("\n");
  return ["画面の図（確認の上に出ます）: 質問の空調機", "", ...CHECK_FACTS.map((f) => `- ${f}`)].join("\n");
}

/** The 予想 figure: the premises, not what is at the listed address. */
export const predictFacts = (v: VerifyVariant): string[] => [
  `${ASK_DEVICE.short} の点: 保持レジスタ 番地 0〜${ASK_LAST} の${Object.keys(ASK_SPOTS).length}つ`,
  `${v.point}: 資料では番地 ${v.doc}、機器では番地 ${v.real}（資料は1始まりで書いてあり、機器の番地より1つ大きい）`,
  `ゲートウェイは、資料どおり番地 ${v.doc} を読む`,
];

export const CHECK_FACTS: readonly string[] = [
  "空調機 AHU-1（BACnet の機器 1201）",
  "資料: 還気温度 analog-input 3・給気温度 analog-input 4",
  "携帯温度計あり（合うとみなす差 ±0.5℃）",
  "BACnet でも、オブジェクトの番号を1つ違えると、同じ機器の別の点の値が例外なしに届くことがある",
];

// ---------------------------------------------------------------- 触る (AHU-8)

export const DEVICE = { name: "空調機 AHU-8", short: "AHU-8", host: "192.0.2.121", port: 502 } as const;
/** What AHU-8 holds. Address 11 is a point the (older) register list does not have. */
export const SPOTS: Readonly<Record<number, Spot>> = {
  10: { point: "還気温度", value: 24.6, unit: "℃" },
  11: { point: "混合空気温度", value: 20.3, unit: "℃" },
  12: { point: "給気温度", value: 16.2, unit: "℃" },
  13: { point: "外気温度", value: 8.4, unit: "℃" },
  14: { point: "還気湿度", value: 45, unit: "%" },
};
export const DEVICE_MAP = mapOf(SPOTS);

export interface Row {
  key: string;
  point: string;
  /** The register list's address. */
  doc: number;
  unit: string;
  /** The handheld meter's reading. */
  meter: number;
  tolerance: number;
}

/** The register list (an older version than the device). */
export const ROWS: readonly Row[] = [
  { key: "ra", point: "還気温度", doc: 10, unit: "℃", meter: 24.8, tolerance: 0.5 },
  { key: "sa", point: "給気温度", doc: 11, unit: "℃", meter: 16.0, tolerance: 0.5 },
  { key: "oa", point: "外気温度", doc: 12, unit: "℃", meter: 8.5, tolerance: 0.5 },
  { key: "rh", point: "還気湿度", doc: 13, unit: "%", meter: 44, tolerance: 3 },
];

const fmt = (n: number, unit: string) => `${n.toFixed(1)}${unit}`;

/** The value read at an address, or null (exception 02). */
export function readValue(address: number): number | null {
  const r = readAt(DEVICE_MAP, address);
  return r.kind === "value" ? r.value : null;
}

/** Whether the row's listed address agrees with the meter (engine). */
export const rowAgrees = (row: Row): boolean => agreesAt(DEVICE_MAP, row.doc, row.meter, row.tolerance);

export type TaskKey = "judge" | "find";
export const TASKS: readonly { key: TaskKey; label: string; doneText: string }[] = [
  {
    key: "judge",
    label: `${ROWS.length}点を計器と比べて、合う・合わないを決める`,
    doneText: "合う点と、合わない点を見分けました。",
  },
  {
    key: "find",
    label: "合わない点の隣の番地を読み、計器と合う番地を見つける",
    doneText: "計器と合う番地が見つかりました。",
  },
];

export type Last =
  | { kind: "measure"; row: Row }
  | { kind: "judge"; row: Row; said: boolean; right: boolean }
  | { kind: "neighbour"; row: Row; address: number };

export interface VerifyProgress {
  index: number;
  measured: string[];
  judged: string[];
  last: Last | null;
  tasks: Record<TaskKey, boolean>;
  done: boolean;
}

/** The 触る state, replayed from sim_actions (read defensively). */
export function verifyProgress(actions: readonly Record<string, unknown>[]): VerifyProgress {
  let index = 0;
  const measured: string[] = [];
  const judged: string[] = [];
  let last: Last | null = null;
  let found = false;
  for (const a of actions) {
    if (a.action === "row") {
      if (typeof a.to === "number" && Number.isInteger(a.to) && a.to >= 0 && a.to < ROWS.length) index = a.to;
      last = null;
      continue;
    }
    const row = ROWS[index];
    if (!row) continue;
    if (a.action === "measure") {
      if (!measured.includes(row.key)) measured.push(row.key);
      last = { kind: "measure", row };
    } else if (a.action === "judge" && typeof a.agrees === "boolean" && measured.includes(row.key)) {
      const right = a.agrees === rowAgrees(row);
      if (right && !judged.includes(row.key)) judged.push(row.key);
      last = { kind: "judge", row, said: a.agrees, right };
    } else if (a.action === "neighbour" && (a.d === -1 || a.d === 1)) {
      const address = row.doc + a.d;
      last = { kind: "neighbour", row, address };
      const v = readValue(address);
      if (!rowAgrees(row) && v !== null && matchesMeter(v, row.meter, row.tolerance)) found = true;
    }
  }
  const tasks = { judge: judged.length === ROWS.length, find: found };
  return { index, measured, judged, last, tasks, done: tasks.judge && tasks.find };
}

/** The request line for an address. */
export const requestText = (address: number): string =>
  `${DEVICE.host}:${DEVICE.port}・保持レジスタ・アドレス ${address}`;

/** The read value of a row's listed address, as shown. */
export function readText(row: Row): string {
  const v = readValue(row.doc);
  return v === null ? "例外 02" : fmt(v, row.unit);
}

export const meterText = (row: Row): string =>
  `${fmt(row.meter, row.unit)}（差 ±${row.tolerance}${row.unit} まで合う）`;

/** Said under the scene. */
export function verifyFeedback(last: Last): string {
  const { row } = last;
  const read = readText(row);
  if (last.kind === "measure")
    return `${row.point}: 資料の番地 ${row.doc} で読んだ値は ${read}、携帯の計器は ${fmt(row.meter, row.unit)} です。合うとみなす差は ±${row.tolerance}${row.unit} です。合う・合わないを選びましょう。`;
  if (last.kind === "judge") {
    if (!last.right)
      return `もう一度くらべましょう。読んだ値 ${read} と計器の ${fmt(row.meter, row.unit)} の差を、±${row.tolerance}${row.unit} と比べます。`;
    return last.said
      ? `そうです。差は ±${row.tolerance}${row.unit} に入っています。番地 ${row.doc} は${row.point}です。`
      : `そうです。${read} と ${fmt(row.meter, row.unit)} は、合うとみなす差を超えています。番地 ${row.doc} の値は、${row.point}ではない点の値です。隣の番地も読んでみましょう。`;
  }
  const v = readValue(last.address);
  if (v === null) return `番地 ${last.address} には点がなく、${DEVICE.short} は例外 02 を返しました。`;
  return matchesMeter(v, row.meter, row.tolerance)
    ? `番地 ${last.address} の値 ${fmt(v, row.unit)} が、計器の ${fmt(row.meter, row.unit)} と合いました。${row.point}は、機器では番地 ${last.address} にあります。`
    : `番地 ${last.address} の値は ${fmt(v, row.unit)} で、計器の ${fmt(row.meter, row.unit)} とは合いません。`;
}

/** 「ことば」 of 触る. */
export const VERIFY_WORDS: readonly [string, string][] = [
  [
    "資料の番地",
    "機器メーカーのレジスタ表に書かれた、点の番地です。ここでは points.csv と同じ0始まりのアドレス（40001 の形なら 40001 がアドレス 0。3-3）で書いています。ずれる原因には、表の版の違いと、0始まり・1始まりの書き違い（3-3）があります。",
  ],
  [
    "携帯の計器",
    "現場で手に持って測る温度計・湿度計です。ゲートウェイとは別の道で、同じ場所の値を測れます。還気と給気に温度差がある、運転中に測ります。合うとみなす差（ここでは ±0.5℃・±3%）を先に決めておきます。",
  ],
  ["例外 02", "16進の 02。機器のその番地に点がないとき、多くの機器が返す返事です（3-2）。"],
  [
    "facility-point-gateway",
    "この道場で例にしているゲートウェイの製品です。points.csv の valid_min・valid_max に範囲を書くと、範囲の外の値に uncertain（あやしい）の印を付けて送ります。",
  ],
];

const RH = ROWS[3] as Row;
const RH_HELD = SPOTS[RH.doc] as Spot;

export const VERIFY_DONE = `${ROWS.length}点の照合を終えました。計器と合ったのは還気温度で、給気温度から先は、機器では資料の番地より1つ後ろにありました。番地 11 には、資料にない点があります。資料の番地 ${RH.doc} には${RH_HELD.point}があり、その値 ${RH_HELD.value} が湿度として ${fmt(RH_HELD.value, RH.unit)} と出ていました。`;

/** The 触る screen as text for `npm run sheet`. */
export function verifySheetTouch(): string {
  const sa = ROWS[1] as Row;
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...VERIFY_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面の表（${DEVICE.name}、${DEVICE.host}:${DEVICE.port}。値は倍率をかけたあと）:`,
    "",
    "| 点 | 資料の番地 | 読んだ値 |",
    "|---|---|---|",
    ...ROWS.map((r) => `| ${r.point} | ${r.doc} | ${readText(r)} |`),
    "",
    "操作: 点の −／＋（4点を順に選ぶ）、「計器で測る」、「合う」「合わない」、「番地 N−1 を読む」「番地 N+1 を読む」。",
    "",
    `ためすこと（${TASKS.length}つ）:`,
    "",
    ...TASKS.map((t, i) => `${i + 1}. ${t.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...ROWS.map(
      (r) =>
        `- ${r.point}を計器で測る: 計器 ${meterText(r)}。「${verifyFeedback({ kind: "measure", row: r })}」`,
    ),
    ...ROWS.map(
      (r) =>
        `- ${r.point}で正しく選ぶ: 「${verifyFeedback({ kind: "judge", row: r, said: rowAgrees(r), right: true })}」`,
    ),
    `- 選び違えると（例: ${sa.point}）: 「${verifyFeedback({ kind: "judge", row: sa, said: true, right: false })}」`,
    ...[sa.doc - 1, sa.doc + 1].map(
      (a) =>
        `- ${sa.point}の番地 ${a} を読む: 「${verifyFeedback({ kind: "neighbour", row: sa, address: a })}」`,
    ),
    `- 還気温度の番地 9 を読む: 「${verifyFeedback({ kind: "neighbour", row: ROWS[0] as Row, address: 9 })}」`,
    `- 全部終えると: 「${VERIFY_DONE}」`,
  ].join("\n");
}
