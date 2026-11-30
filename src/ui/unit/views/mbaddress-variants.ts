import {
  type DocForm,
  formatDocAddress,
  hexByte,
  type ModbusDeviceMap,
  type ModbusReply,
  type ModbusTable,
  modbusRead,
  type ReadFunctionCode,
  readDocAddress,
} from "../../../engine";
import { fcText, scaledText, TABLE_NAME } from "./mbtable-variants";

/**
 * Unit 3-3 「40001は何番地？」. Only inputs are written here: a device's registers and, for
 * each task, which register the document names and how the document writes it. The
 * document's number (40002, 300003, 3), the table, the function code, the request's
 * address and the device's reply all come from src/engine/modbus-table.ts.
 */

export interface MbRegister {
  name: string;
  raw: number;
  scale: number;
  unit: string;
}

/** A device's registers: table → number in the table (from 1) → the register. */
export type MbRegisters = Partial<Record<ModbusTable, Readonly<Record<number, MbRegister>>>>;

export interface MbAddressTaskInput {
  form: DocForm;
  table: ModbusTable;
  /** The request's 0-based address of the register the document names. */
  address: number;
}

export interface MbAddressVariantInput {
  id: string;
  holdout?: boolean;
  device: string;
  registers: MbRegisters;
  /** The register the 予想 asks about, and how its document writes it. */
  ask: MbAddressTaskInput;
  /** The three documents of 触る, one per way of writing. */
  tasks: readonly [MbAddressTaskInput, MbAddressTaskInput, MbAddressTaskInput];
}

const R = (name: string, raw: number, scale: number, unit: string): MbRegister => ({
  name,
  raw,
  scale,
  unit,
});

export const MBADDRESS_VARIANT_INPUTS: readonly MbAddressVariantInput[] = [
  {
    id: "3-3-a",
    device: "空調機 AHU-2",
    registers: {
      holding_register: {
        1: R("給気温度の設定値", 220, 0.1, "℃"),
        2: R("室温の設定値", 260, 0.1, "℃"),
        3: R("湿度の設定値", 500, 0.1, "%"),
        4: R("ファンの速度の設定", 800, 0.1, "%"),
      },
      input_register: {
        1: R("給気温度", 218, 0.1, "℃"),
        2: R("還気温度", 254, 0.1, "℃"),
        3: R("外気温度", 123, 0.1, "℃"),
        4: R("還気湿度", 485, 0.1, "%"),
        5: R("外気湿度", 610, 0.1, "%"),
      },
    },
    ask: { form: "5digit", table: "holding_register", address: 0 },
    tasks: [
      { form: "5digit", table: "holding_register", address: 1 },
      { form: "6digit", table: "input_register", address: 2 },
      { form: "zero", table: "input_register", address: 3 },
    ],
  },
  {
    id: "3-3-b",
    device: "電力量計 PM-1",
    registers: {
      input_register: {
        101: R("電圧", 2021, 0.1, "V"),
        102: R("電流", 153, 0.1, "A"),
        103: R("有効電力", 268, 0.1, "kW"),
        104: R("周波数", 600, 0.1, "Hz"),
      },
      holding_register: {
        107: R("電力の警報の下限", 50, 0.1, "kW"),
        108: R("電力の警報の上限", 300, 0.1, "kW"),
        109: R("警報の遅れ時間", 10, 1, "秒"),
      },
    },
    ask: { form: "5digit", table: "holding_register", address: 107 },
    tasks: [
      { form: "5digit", table: "holding_register", address: 107 },
      { form: "6digit", table: "input_register", address: 102 },
      { form: "zero", table: "input_register", address: 101 },
    ],
  },
  {
    id: "3-3-h",
    holdout: true,
    device: "冷凍機 R-2",
    registers: {
      input_register: {
        8: R("冷水入口温度", 125, 0.1, "℃"),
        9: R("冷水出口温度", 72, 0.1, "℃"),
        10: R("冷却水入口温度", 301, 0.1, "℃"),
      },
      holding_register: {
        1: R("冷水温度の設定値", 70, 0.1, "℃"),
        2: R("運転台数の上限", 2, 1, "台"),
        3: R("冷水温度の下限", 50, 0.1, "℃"),
      },
    },
    ask: { form: "5digit", table: "input_register", address: 8 },
    tasks: [
      { form: "5digit", table: "input_register", address: 8 },
      { form: "6digit", table: "holding_register", address: 1 },
      { form: "zero", table: "input_register", address: 9 },
    ],
  },
];

export interface MbAddressTask extends MbAddressTaskInput {
  /** The number as the document writes it (from the engine). */
  written: string;
  number: number;
  functionCode: ReadFunctionCode;
  point: MbRegister;
}

export interface MbAddressVariant extends Omit<MbAddressVariantInput, "ask" | "tasks"> {
  ask: MbAddressTask;
  tasks: readonly MbAddressTask[];
}

function buildTask(regs: MbRegisters, t: MbAddressTaskInput): MbAddressTask {
  const written = formatDocAddress(t.table, t.address, t.form);
  const d = readDocAddress(written, t.form, t.table);
  const point = regs[d.table]?.[d.number];
  if (!point || d.address !== t.address) throw new Error(`3-3: no register at ${written}`);
  return { ...t, written, number: d.number, functionCode: d.functionCode, point };
}

export const MBADDRESS_VARIANTS: readonly MbAddressVariant[] = MBADDRESS_VARIANT_INPUTS.map((v) => ({
  ...v,
  ask: buildTask(v.registers, v.ask),
  tasks: v.tasks.map((t) => buildTask(v.registers, t)),
}));

export function registersMap(regs: MbRegisters): ModbusDeviceMap {
  const m: Partial<Record<ModbusTable, Record<number, number>>> = {};
  for (const [table, rows] of Object.entries(regs) as [ModbusTable, Record<number, MbRegister>][])
    m[table] = Object.fromEntries(Object.entries(rows).map(([n, r]) => [n, r.raw]));
  return m;
}

export const regReading = (r: MbRegister, raw = r.raw): string => `${scaledText(raw, r.scale)}${r.unit}`;

/** The table digit the 5- and 6-digit forms put in front. */
export const tableDigit = (t: MbAddressTask): string => t.written[0] ?? "";

export function mbaddressVars(v: MbAddressVariant): Record<string, string> {
  const a = v.ask;
  return {
    device: v.device,
    point: a.point.name,
    doc: a.written,
    number: String(a.number),
    wire: String(a.address),
    digit: tableDigit(a),
    table: TABLE_NAME[a.table],
  };
}

/** How the document writes the register, in words. */
export const FORM_LABEL: Record<DocForm, string> = {
  "5digit": "5桁の書き方",
  "6digit": "6桁の書き方",
  zero: "0始まりの書き方",
};

/** The document's line for a task: 「室温の設定値　40002」. */
export const docLine = (t: MbAddressTask): string =>
  t.form === "zero"
    ? `${t.point.name}　${TABLE_NAME[t.table]} アドレス ${t.written}`
    : `${t.point.name}　${t.written}`;

/** The largest address a request can carry (V1.1b3 §4.4: 0 to 65535). */
export const MAX_ADDRESS = 0xffff;

export interface MbAddressRead {
  task: MbAddressTask;
  /** The address the learner wrote. */
  address: number;
  reply: ModbusReply;
  right: boolean;
}

export interface MbAddressProgress {
  reached: number;
  current: MbAddressTask | null;
  last: MbAddressRead | null;
  done: boolean;
}

const isAddress = (x: unknown): x is number =>
  typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= MAX_ADDRESS;

/** The tasks in order; a read counts for the task being asked only (payloads read defensively). */
export function mbaddressProgress(
  actions: readonly Record<string, unknown>[],
  v: MbAddressVariant,
): MbAddressProgress {
  const map = registersMap(v.registers);
  let reached = 0;
  let last: MbAddressRead | null = null;
  for (const a of actions) {
    const task = v.tasks[reached];
    if (!task || a.action !== "read" || a.task !== reached || !isAddress(a.address)) continue;
    const reply = modbusRead(map, task.functionCode, a.address);
    const right = a.address === task.address;
    last = { task, address: a.address, reply, right };
    if (right) reached += 1;
  }
  return { reached, current: v.tasks[reached] ?? null, last, done: reached >= v.tasks.length };
}

/** The reply line after a read (the same text the sheet shows). */
export function mbaddressReply(v: MbAddressVariant, r: MbAddressRead): string {
  const t = r.task;
  if (r.reply.kind === "exception")
    return `例外応答が返りました（${fcText(t.functionCode)} に 0x80 を足した ${hexByte(r.reply.functionCode)}・例外コード ${fcText(r.reply.code)}：この機器で使えないアドレス、ILLEGAL DATA ADDRESS）。アドレス ${r.address}（表の中の番号では ${r.address + 1}）は、この機器の${TABLE_NAME[t.table]}にありません。もう一度入れましょう。`;
  if (r.right)
    return `そうです。${t.point.name}の ${regReading(t.point, r.reply.value)} が返りました。${rightNote(t)}`;
  const got = v.registers[r.reply.table]?.[r.reply.number];
  const name = got ? `${got.name}の ${regReading(got, r.reply.value)}` : String(r.reply.value);
  const off = r.address - t.address;
  const near = Math.abs(off) === 1 ? "1ずれて、隣の点を読んでいます。" : "資料の点ではありません。";
  return `${TABLE_NAME[r.reply.table]} ${r.reply.number}番、${name} が返りました。${near}${t.form === "zero" ? "この資料は、はじめから0始まりで書いています。" : "表の中の番号は1から、要求のアドレスは0から数えます。"}もう一度入れましょう。`;
}

function rightNote(t: MbAddressTask): string {
  if (t.form === "zero")
    return `この資料は、はじめから0始まりのアドレスで書いているので、${t.written} をそのまま書きます。この製品の points.csv の address 列も0始まりです。`;
  const rest = t.written.slice(1);
  return `頭の ${tableDigit(t)} は${TABLE_NAME[t.table]}（機能コード ${fcText(t.functionCode)}）、残りの ${rest} が表の中の番号 ${t.number} です。要求のアドレスは0から数えるので ${t.address} です。`;
}

/** What 触る says when the number cannot be sent. */
export const OUT_OF_RANGE = `要求のアドレスは 0〜${MAX_ADDRESS} の整数です。この数は要求に書けません。もう一度入れましょう。`;

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const MBADDRESS_WORDS: readonly [string, string][] = [
  ["表の中の番号", "それぞれの表の中で、点に1から付けた番号です。"],
  ["要求のアドレス", `要求に書く、表の先頭から0で数えた位置です。0〜${MAX_ADDRESS} です。`],
  [
    "資料の書き方",
    "資料によって違います。表の種類の数字（コイル 0・入力ビット 1・入力レジスタ 3・保持レジスタ 4）を頭に付けて 5桁や6桁で書く資料も、はじめから0始まりで書く資料もあります。6桁は、番号が 9999 を超えるときに使う書き方です。頭に 2 を使う表はありません。書き方の説明がない資料は、値の分かっている点を読んで、ずれていないかを確かめます。",
  ],
];

/** Shown when the three documents are read (the 用語's word appears in 触る first, L-013). */
export const MBADDRESS_DONE =
  "規格が決めているのは、表の中の番号は1から、要求のアドレスは0から数えることです。表の数字を頭に付ける書き方は、規格の外の慣習です。資料によっては、要求のアドレスをオフセットとも書きます（この製品の points.csv の offset 列は、読んだ値に足す数で、別のものです）。";

/** A task of 触る: its title. */
export const taskTitle = (t: MbAddressTask): string => `${FORM_LABEL[t.form]}の資料「${docLine(t)}」を読む`;

/**
 * The 触る screen as text for `npm run sheet`: ことば, the documents in order, and what the
 * screen replies to the right address, to the address one off, and to the number as written.
 */
export function mbaddressSheetTouch(v: MbAddressVariant): string {
  const map = registersMap(v.registers);
  const say = (t: MbAddressTask, address: number) =>
    address > MAX_ADDRESS
      ? OUT_OF_RANGE
      : mbaddressReply(v, {
          task: t,
          address,
          reply: modbusRead(map, t.functionCode, address),
          right: address === t.address,
        });
  const lines = v.tasks.flatMap((t, i) => {
    const naive = t.form === "zero" ? t.address - 1 : t.number;
    return [
      `${i + 1}. ${taskTitle(t)}`,
      `   - ${t.address} を入れると: 「${say(t, t.address)}」`,
      `   - ${naive} を入れると: 「${say(t, naive)}」`,
      ...(t.form === "zero" ? [] : [`   - ${t.written} を入れると: 「${say(t, Number(t.written))}」`]),
    ];
  });
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...MBADDRESS_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `機器: ${v.device}。資料の1行（点の名前と番号）が出ます。「要求のアドレス」の欄に数を入れて「読む」を押すと、要求（機能コードとアドレス）と機器の返事が出ます。機能コードは資料の表から決まり、画面に出ています。合うと次の資料へ進みます。`,
    "",
    ...lines,
    "",
    `3つとも読むと: 「3つの書き方の資料を、要求のアドレスに直して読みました。${MBADDRESS_DONE}」`,
  ].join("\n");
}
