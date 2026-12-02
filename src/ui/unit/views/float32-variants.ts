import {
  combineWords,
  encodeWords,
  FLOAT32_BIAS,
  type Float32Parts,
  formatReading,
  hex8,
  hex16,
  matchesReference,
  orderedBytes,
  orderParts,
  PRODUCT_ORDER_SETTINGS,
  powerOfTwo,
  type Registers,
  type SizeClass,
  significand,
  sizeClass,
  swappedReading,
  TINY_POWER,
  WORD_ORDERS,
  type WordOrder,
} from "../../../engine";

/**
 * Unit 4-5 「float32 の中の3つの部分」: one air handler keeps its supply air temperature as a
 * float32 in CDAB; the gateway reads it in ABCD (facility-point-gateway's default) and shows
 * 2.36e-41. The learner picks each of the four orders and sees the value and the three parts
 * of the float32; all numbers come from src/engine/float32.ts and wordorder.ts.
 *
 * The air handler AHU-12 (192.0.2.170) is this unit's own (L-035・L-063). The 確認 uses 2-6's
 * power meter PM-14 with the same point (有効電力, holding registers 10・11, float32).
 *
 * Product facts: modbus/decode.py (word_order reverses the registers, byte_order swaps the
 * bytes inside each; both default big), mapping.py (NaN and infinities are sent as bad with
 * no value; any other float goes as read), valuecheck.py (valid_min / valid_max lower good to
 * uncertain; the sample is still sent).
 */

export const AHU = { name: "空調機 AHU-12", short: "AHU-12", host: "192.0.2.170", port: 502 } as const;
/** What AHU-12 holds at holding registers 20・21: 23.5 in CDAB. */
export const TRUE_VALUE = 23.5;
export const DEVICE_ORDER: WordOrder = "CDAB";
export const REGISTERS: Registers = encodeWords(TRUE_VALUE, DEVICE_ORDER);
export const ADDRESS = 20;
/** The hand-held thermometer, and how close counts as agreeing (as 4-2: ±0.5℃). */
export const METER = 23.4;
export const TOLERANCE = 0.5;

// ---------------------------------------------------------------- 予想

export interface Float32Variant {
  id: string;
  holdout?: boolean;
  value: number;
}

export const FLOAT32_VARIANTS: readonly Float32Variant[] = [
  { id: "4-5-a", value: 17.4 },
  { id: "4-5-b", value: -12.3 },
  { id: "4-5-h", holdout: true, value: 18.7 },
];

export const SIZE_TEXT: Readonly<Record<SizeClass, string>> = {
  tiny: "大きさが 0.001 より小さな数",
  huge: "大きさが 100万 より大きな数",
  other: "元の値に近い数",
};

const spaced = (bytes: readonly number[]) => bytes.map(hex8).join(" ");
/** A reading with a minus that reads as one in Japanese text (U+2212); e-41 keeps its hyphen. */
export const fmtReading = (n: number): string => formatReading(n).replace(/^-/, "−");
/** A plain number with U+2212 for its minus. */
const fmtValue = (n: number): string => (n < 0 ? `−${String(-n)}` : String(n));

/** The bytes of `value` as a device keeping it in ABCD holds them. */
export const abcdBytes = (value: number) => orderedBytes(encodeWords(value, "ABCD"), "ABCD");
/** The same bytes, the registers read the other way round. */
export const swappedBytes = (value: number) => orderedBytes(encodeWords(value, "ABCD"), "CDAB");

export function float32Vars(v: Float32Variant): Record<string, string> {
  const right = sizeClass(swappedReading(v.value));
  const others = (["tiny", "huge", "other"] as const).filter((c) => c !== right);
  const read = fmtReading(swappedReading(v.value));
  return {
    value: fmtValue(v.value),
    right: SIZE_TEXT[right],
    w1: SIZE_TEXT[others[0] ?? "other"],
    w2: SIZE_TEXT[others[1] ?? "other"],
    answer: `${SIZE_TEXT[right]}です。${fmtValue(v.value)} は float32 で ${spaced(abcdBytes(v.value))} です。2つのレジスタを逆にすると ${spaced(swappedBytes(v.value))} になり、${read} と出ます。`,
  };
}

// ---------------------------------------------------------------- 触る

export interface OrderRead {
  order: WordOrder;
  bytes: [number, number, number, number];
  parts: Float32Parts;
  value: number;
  agrees: boolean;
}

export function readAs(order: WordOrder): OrderRead {
  const value = combineWords(REGISTERS, order);
  return {
    order,
    bytes: orderedBytes(REGISTERS, order),
    parts: orderParts(REGISTERS, order),
    value,
    agrees: matchesReference(value, METER, TOLERANCE),
  };
}

const bin = (n: number, width: number) => n.toString(2).padStart(width, "0");

/** The 32 bits split as sign | exponent | fraction. */
export function bitGroups(p: Float32Parts): [string, string, string] {
  return [bin(p.sign, 1), bin(p.exponent, 8), bin(p.fraction, 23)];
}

/** The 1.xxx part, cut to 6 digits (with 約) when it runs longer. */
const shortSignificand = (p: Float32Parts): string => {
  const s = significand(p);
  const shown = Number(s.toPrecision(6));
  return shown === s ? String(s) : `約 ${String(shown)}`;
};
const minus = (n: number): string => (n < 0 ? `−${String(-n)}` : String(n));

/** How the value is made from the parts, as one line. */
export function partsLine(p: Float32Parts): string {
  const sign = p.sign === 1 ? "符号が 1 なのでマイナス、" : "";
  if (p.kind === "normal") {
    const pow = powerOfTwo(p);
    return `${sign}2 の ${minus(pow)} 乗（${p.exponent} − ${FLOAT32_BIAS}）× ${shortSignificand(p)} = ${fmtReading(p.value)}`;
  }
  if (p.kind === "tiny")
    return `指数の8ビットがすべて 0 なので、${sign}残りの23ビットの数 ${p.fraction} × 2 の ${minus(TINY_POWER)} 乗 = ${fmtReading(p.value)}`;
  if (p.kind === "zero") return "32ビットとも 0 なので 0";
  return "指数の8ビットがすべて 1 なので、数ではない値（無限大か NaN）";
}

/** The result rows: [label, text]. */
export function orderRows(r: OrderRead): [string, string][] {
  const set = PRODUCT_ORDER_SETTINGS[r.order];
  return [
    ["4バイト", spaced(r.bytes)],
    ["読んだ値", `${fmtReading(r.value)}℃（温度計 ${METER}℃）`],
    ["中身", partsLine(r.parts)],
    ["points.csv", `word_order ${set.word_order}・byte_order ${set.byte_order}`],
  ];
}

export function orderFeedback(r: OrderRead): string {
  const head = `${r.order} でつなぐと ${fmtReading(r.value)} です。`;
  if (r.agrees)
    return `${head}温度計の ${METER}℃ と ±${TOLERANCE}℃ で合いました。指数の8ビット ${r.parts.exponent} から ${FLOAT32_BIAS} を引いて、2 の ${powerOfTwo(r.parts)} 乗の ${2 ** powerOfTwo(r.parts)}。${2 ** powerOfTwo(r.parts)} × ${significand(r.parts)} = ${fmtReading(r.value)} です。この機器は、2つ目のレジスタに上位のワードを入れています。`;
  if (r.parts.kind === "tiny")
    return `${head}指数の8ビットがすべて 0 になり、0 にとても近い数として読まれました。温度として出る数ではありません。`;
  return `${head}温度計と合いません。`;
}

export type TaskKey = "default" | "match" | "all";
export const TASKS: readonly { key: TaskKey; label: string; doneText: string }[] = [
  {
    key: "default",
    label: "既定の ABCD で読む",
    doneText: `${formatReading(readAs("ABCD").value)} と出ました。`,
  },
  { key: "match", label: "温度計と合う並べ方を見つける", doneText: `${DEVICE_ORDER} で合いました。` },
  { key: "all", label: "4つの並べ方をすべてためす", doneText: "4つとも見ました。" },
];

export interface Float32Progress {
  order: WordOrder | null;
  last: OrderRead | null;
  tasks: Record<TaskKey, boolean>;
  done: boolean;
}

export function float32Progress(actions: readonly Record<string, unknown>[]): Float32Progress {
  let last: OrderRead | null = null;
  const seen = new Set<WordOrder>();
  const tasks: Record<TaskKey, boolean> = { default: false, match: false, all: false };
  for (const a of actions) {
    if (a.action !== "order") continue;
    const o = a.order;
    if (typeof o !== "string" || !(WORD_ORDERS as readonly string[]).includes(o)) continue;
    last = readAs(o as WordOrder);
    seen.add(last.order);
    if (last.order === "ABCD") tasks.default = true;
    if (last.agrees) tasks.match = true;
  }
  tasks.all = seen.size === WORD_ORDERS.length;
  return { order: last?.order ?? null, last, tasks, done: Object.values(tasks).every(Boolean) };
}

export const FLOAT32_WORDS: readonly [string, string][] = [
  [
    "float32",
    `小数を 32ビットで表す形です（1-4）。左から、1ビットの符号（0 がプラス）、8ビットの指数、23ビットの残りに分けます。指数の8ビットが 1〜254 のときは、値 ＝ 2 の（指数の8ビット − ${FLOAT32_BIAS}）乗 × 1.残り です。1.残り は、残りの23ビットを2進数の小数点の下に並べ、頭に 1. を付けた数です。指数の8ビットがすべて 0 のときだけ、頭に 1. を付けず、値 ＝ 残りの23ビットの数 × 2 の ${minus(TINY_POWER)} 乗 です（${minus(TINY_POWER)} は −126 − 23）。`,
  ],
  [
    "並べ方の名前",
    "読んだ2つのレジスタの4バイトを、1つ目を A B、2つ目を C D と呼び、つなぐ順で ABCD・CDAB・BADC・DCBA と書きます（4-4）。",
  ],
  [
    "facility-point-gateway",
    "points.csv の word_order（2つのレジスタの順）と byte_order（レジスタの中の2バイトの順）の組で、4つの並べ方を選びます。どちらも空なら big で、ABCD です。読んだ値が NaN や無限大なら value を送らず quality を bad にしますが、それ以外の数は、どんなに小さくても大きくても、値は読んだまま送ります。points.csv に valid_min・valid_max を書いた点は、範囲の外の値の quality を uncertain に下げて送ります。並べ方の名前（ABCD など）は、機器のメーカーによって呼び方が違うことがあります。",
  ],
];

export const FLOAT32_DONE =
  "同じ2つのレジスタでも、並べ方で値がまったく変わりました。合う並べ方は、温度計のような別の値で決めました。";

// ---------------------------------------------------------------- figures

export function predictFacts(v: Float32Variant): string[] {
  const regs = encodeWords(v.value, "ABCD");
  return [
    `機器が入れた値: ${fmtValue(v.value)}℃（float32）`,
    `2つのレジスタ: ${hex16(regs[0])} ${hex16(regs[1])}（16進数。1つ目が上位）`,
    "読む側: 2つ目のレジスタを上位にしてつなぐ",
  ];
}

export const CHECK_FACTS: readonly string[] = [
  "読む点: 電力量計の有効電力（float32、保持レジスタ 10・11、定格 500 kW）",
  "points.csv: word_order・byte_order は空のまま",
  "クラウドの値: 2.72e+23 kW",
];

export function float32SheetStage(v: Float32Variant, step: "predict" | "check"): string {
  if (step === "predict")
    return ["画面の図（問いの上に出ます）: 機器のレジスタ", "", ...predictFacts(v).map((f) => `- ${f}`)].join(
      "\n",
    );
  return ["画面の図（確認の上に出ます）: 質問の電力量計", "", ...CHECK_FACTS.map((f) => `- ${f}`)].join("\n");
}

export function float32SheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...FLOAT32_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `画面の図: ${AHU.name}（${AHU.host}:${AHU.port}）の給気温度、保持レジスタ ${ADDRESS}・${ADDRESS + 1} は ${hex16(REGISTERS[0])} ${hex16(REGISTERS[1])}。ゲートウェイの画面には ${formatReading(readAs("ABCD").value)}℃。現場の携帯温度計は ${METER}℃（±${TOLERANCE}℃ で合うとみなす）。`,
    "",
    `操作: 並べ方のボタン（${WORD_ORDERS.join("・")}）。押すと結果の表と、32ビットを 符号｜指数｜残り に分けた並びが出ます。`,
    "",
    `ためすこと（${TASKS.length}つ）:`,
    "",
    ...TASKS.map((t, i) => `${i + 1}. ${t.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...WORD_ORDERS.map((o) => {
      const r = readAs(o);
      return `- ${o}: ${orderRows(r)
        .map(([a, b]) => `${a} ${b}`)
        .join("／")}。ビット ${bitGroups(r.parts).join("｜")}。「${orderFeedback(r)}」`;
    }),
    `- 全部終えると: 「${FLOAT32_DONE}」`,
  ].join("\n");
}
