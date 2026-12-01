import {
  asInt16,
  type IntType,
  int16Misreads,
  PRODUCT_DEFAULT_INT,
  REGISTER_SIZE,
  readInt,
  scaledInt,
  topBit,
} from "../../../engine";

/**
 * Unit 4-6 「符号付きと符号なし」: AHU-12 (4-5's air handler, 192.0.2.170) keeps its outdoor
 * air temperature at holding register 30 as int16 ×0.1. The learner reads a winter morning's
 * five values as uint16 or int16 and opens one value's 16 bits; every number comes from
 * src/engine/signed.ts.
 *
 * Product facts: modbus/decode.py (uint16 / int16 with struct ">H" / ">h"), config/models.py
 * (a register point with an empty data_type is read as uint16), value = raw × scale + offset.
 */

export const AHU = { name: "空調機 AHU-12", short: "AHU-12", host: "192.0.2.170", port: 502 } as const;
export const ADDRESS = 30;
export const SCALE = 0.1;

/** A minus sign that reads as one in Japanese text (U+2212). */
export const fmtNum = (n: number): string => (n < 0 ? `−${String(-n)}` : String(n));
/** A temperature with one decimal place (×0.1), e.g. −10.0. */
export const fmtTemp = (n: number): string => (n < 0 ? `−${(-n).toFixed(1)}` : n.toFixed(1));

// ---------------------------------------------------------------- 予想

export interface SignedVariant {
  id: string;
  holdout?: boolean;
  register: number;
}

export const SIGNED_VARIANTS: readonly SignedVariant[] = [
  { id: "4-6-a", register: 65521 },
  { id: "4-6-b", register: 235 },
  { id: "4-6-h", holdout: true, register: 65486 },
];

export function signedVars(v: SignedVariant): Record<string, string> {
  const r = v.register;
  const right = asInt16(r);
  const neg = topBit(r) === 1;
  const [w1, w2] = int16Misreads(r);
  const temp = fmtTemp(scaledInt(r, "int16", SCALE));
  const answer = neg
    ? `${fmtNum(right)} です。int16 では、最上位のビットが 1 の数はマイナスで、${r} − ${REGISTER_SIZE} = ${fmtNum(right)} です。×${SCALE} で ${temp}℃ になります。`
    : `${fmtNum(right)} です。最上位のビットが 0 の数（32767 以下）は、int16 でも uint16 でも同じです。×${SCALE} で ${temp}℃ です。`;
  return {
    register: String(r),
    right: fmtNum(right),
    w1: fmtNum(w1),
    w2: fmtNum(w2),
    answer,
  };
}

// ---------------------------------------------------------------- 触る

/** A winter morning's readings of the outdoor air temperature (as the device keeps them). */
export const READINGS: readonly { time: string; register: number }[] = [
  { time: "05:00", register: 25 },
  { time: "05:30", register: 5 },
  { time: "06:00", register: 65531 },
  { time: "06:30", register: 65521 },
  { time: "07:00", register: 65506 },
];

export const TYPES: readonly IntType[] = ["uint16", "int16"];

const bin16 = (r: number): string => {
  const b = r.toString(2).padStart(16, "0");
  return `${b.slice(0, 4)} ${b.slice(4, 8)} ${b.slice(8, 12)} ${b.slice(12)}`;
};

/** The 16 bits as [top bit, the other 15] for the screen. */
export function bitsOf(register: number): [string, string] {
  const s = bin16(register);
  return [s.slice(0, 1), s.slice(1)];
}

/** One row: [time, register, value read as `type` ×0.1]. */
export function readingRows(type: IntType): [string, string, string][] {
  return READINGS.map((x) => [x.time, String(x.register), `${fmtTemp(scaledInt(x.register, type, SCALE))}℃`]);
}

/** How the selected value is read, one line. */
export function bitLine(register: number, type: IntType): string {
  const top = topBit(register);
  if (type === "uint16")
    return `uint16: 16ビットすべてを数として読み、${register}。×${SCALE} で ${fmtTemp(scaledInt(register, type, SCALE))}℃`;
  if (top === 0)
    return `int16: 最上位のビットが 0 なのでプラス。${register} のまま。×${SCALE} で ${fmtTemp(scaledInt(register, type, SCALE))}℃`;
  const v = asInt16(register);
  return `int16: 最上位のビットが 1 なのでマイナス。${register} − ${REGISTER_SIZE} = ${fmtNum(v)}。×${SCALE} で ${fmtTemp(scaledInt(register, type, SCALE))}℃`;
}

export function signedFeedback(type: IntType, row: number): string {
  const x = READINGS[row] ?? READINGS[0];
  if (!x) return "";
  const v = readInt(x.register, type);
  if (type === "uint16" && topBit(x.register) === 1)
    return `${x.time} の ${x.register} を uint16 で読むと、${fmtTemp(scaledInt(x.register, type, SCALE))}℃ です。外気温として出る数ではありません。`;
  if (type === "int16" && topBit(x.register) === 1)
    return `${x.time} の ${x.register} を int16 で読むと ${fmtNum(v)} で、×${SCALE} の ${fmtTemp(scaledInt(x.register, type, SCALE))}℃ です。0℃ を下回った朝の温度になりました。`;
  return `${x.time} の ${x.register} は最上位のビットが 0 で、uint16 でも int16 でも ${fmtNum(v)} です。`;
}

export type TaskKey = "uint" | "int" | "bits";
export const TASKS: readonly { key: TaskKey; label: string; doneText: string }[] = [
  { key: "uint", label: "uint16 で5回分を読む", doneText: "0℃ を下回った回が、6000℃ を超えました。" },
  { key: "int", label: "int16 で5回分を読む", doneText: "マイナスの温度になりました。" },
  {
    key: "bits",
    label: "最上位のビットが 1 の回を int16 で開く",
    doneText: `${REGISTER_SIZE} を引くと、マイナスの数になりました。`,
  },
];

export interface SignedProgress {
  type: IntType | null;
  row: number;
  tasks: Record<TaskKey, boolean>;
  done: boolean;
}

export function signedProgress(actions: readonly Record<string, unknown>[]): SignedProgress {
  let type: IntType | null = null;
  let row = 0;
  const tasks: Record<TaskKey, boolean> = { uint: false, int: false, bits: false };
  const mark = () => {
    if (type === "uint16") tasks.uint = true;
    if (type === "int16") {
      tasks.int = true;
      const x = READINGS[row];
      if (x && topBit(x.register) === 1) tasks.bits = true;
    }
  };
  for (const a of actions) {
    if (a.action === "type") {
      const to = a.to;
      if (to === "uint16" || to === "int16") type = to;
      mark();
    } else if (a.action === "row") {
      const to = a.to;
      if (typeof to === "number" && Number.isInteger(to) && to >= 0 && to < READINGS.length) row = to;
      mark();
    }
  }
  return { type, row, tasks, done: Object.values(tasks).every(Boolean) };
}

export const SIGNED_WORDS: readonly [string, string][] = [
  ["uint16", "16ビットを、符号なしの整数として読む型です。0〜65535 になります（1-4 のレジスタの数）。"],
  [
    "int16",
    "16ビットを、符号付きの整数として読む型です。−32768〜32767 になります。左端の最上位のビットが 1 なら、マイナスの数です。16ビットで表せる数は 0〜65535 の 65536 通りです。int16 は、このうち 32768〜65535 をマイナスに当て、−1 を 65535、−2 を 65534 のように「65536 を足した数」で入れます。だから 65536 を引くと元に戻ります。",
  ],
  [
    "facility-point-gateway",
    `points.csv の data_type に、uint16・int16・uint32・int32・float32 などを書きます。保持レジスタと入力レジスタの点で data_type を空にすると、${PRODUCT_DEFAULT_INT} として読みます。読んだ数に scale を掛け、offset を足して送ります。`,
  ],
];

export const SIGNED_DONE =
  "同じ16ビットでも、型を変えると値が変わりました。違いが出たのは、最上位のビットが 1 の回だけでした。";

// ---------------------------------------------------------------- figures

export function predictFacts(v: SignedVariant): string[] {
  return [
    `読む点: 空調機の外気温度（保持レジスタ ${ADDRESS}）。レジスタ表では int16・×${SCALE}`,
    `読んだレジスタの値: ${v.register}（uint16 として見た数）`,
    "int16 の範囲: −32768〜32767",
  ];
}

export const CHECK_FACTS: readonly string[] = [
  "表の4点: 外気温度・冷凍倉庫の庫内温度・積算電力量・運転状態",
  "書く欄: points.csv の data_type と scale",
];

export function signedSheetStage(v: SignedVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return ["画面の図（問いの上に出ます）: 読む点", "", ...predictFacts(v).map((f) => `- ${f}`)].join("\n");
  return ["画面の図（確認の上に出ます）: 質問のレジスタ表", "", ...CHECK_FACTS.map((f) => `- ${f}`)].join(
    "\n",
  );
}

export function signedSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...SIGNED_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面の図: ${AHU.name}（${AHU.host}:${AHU.port}）の外気温度、保持レジスタ ${ADDRESS}（レジスタ表では int16・×${SCALE}）。冬の朝の5回分のレジスタの値: ${READINGS.map((x) => `${x.time} ${x.register}`).join("・")}。`,
    "",
    "操作: data_type のボタン（uint16・int16）と、開く回の −／＋。表と、開いた回の16ビットが出ます。",
    "",
    `ためすこと（${TASKS.length}つ）:`,
    "",
    ...TASKS.map((t, i) => `${i + 1}. ${t.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...TYPES.map(
      (t) =>
        `- ${t} の表: ${readingRows(t)
          .map(([a, b, c]) => `${a} ${b} → ${c}`)
          .join("／")}`,
    ),
    ...READINGS.map(
      (x, i) =>
        `- ${x.time} を開く: ビット ${bin16(x.register)}。${TYPES.map((t) => `${bitLine(x.register, t)}「${signedFeedback(t, i)}」`).join(" ")}`,
    ),
    `- 全部終えると: 「${SIGNED_DONE}」`,
  ].join("\n");
}
