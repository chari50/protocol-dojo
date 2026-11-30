import {
  applyScale,
  hexByte,
  isRegisterTable,
  MODBUS_TABLES,
  type ModbusDeviceMap,
  type ModbusReply,
  type ModbusTable,
  modbusRead,
  type ReadFunctionCode,
  readFunctionCode,
  tableOfFunctionCode,
} from "../../../engine";

/**
 * Unit 3-2 「Modbus の4つの表と機能コード」. Only inputs are written here: a device with one
 * point in each of the four tables. Which table a function code reads, the reply a device
 * with separate tables gives (a value, or exception 02), the exception function code and
 * every scaled reading come from src/engine (modbus-table.ts, scale.ts).
 */

/** Names of the four tables as the unit writes them. */
export const TABLE_NAME: Record<ModbusTable, string> = {
  coil: "コイル",
  discrete_input: "入力ビット",
  input_register: "入力レジスタ",
  holding_register: "保持レジスタ",
};

/** The read function codes with their names in the spec (V1.1b3 §6.1–§6.4), 01–04. */
export const FC_NAME: Record<ReadFunctionCode, string> = {
  1: "Read Coils",
  2: "Read Discrete Inputs",
  3: "Read Holding Registers",
  4: "Read Input Registers",
};

export const READ_FCS: readonly ReadFunctionCode[] = MODBUS_TABLES.map(readFunctionCode);

/** "04" as the unit writes a function code. */
export const fcText = (fc: number): string => String(fc).padStart(2, "0");

export interface MbPoint {
  key: string;
  name: string;
  table: ModbusTable;
  /** The number in the table, from 1. */
  number: number;
  /** A bit (0/1) or a 16-bit whole number. */
  raw: number;
  /** For registers: the scale of the register list and the unit. */
  scale?: number;
  unit?: string;
  /** For bits: what 0 and 1 mean. */
  states?: readonly [string, string];
}

export interface MbTableVariant {
  id: string;
  holdout?: boolean;
  /** The device, e.g. 「空調機 AHU-1」. */
  device: string;
  /** The four points, one per table, in the order the 触る asks them. The first is an input register. */
  points: readonly MbPoint[];
}

export const MBTABLE_VARIANTS: readonly MbTableVariant[] = [
  {
    id: "3-2-a",
    device: "空調機 AHU-1",
    points: [
      { key: "oat", name: "外気温度", table: "input_register", number: 5, raw: 123, scale: 0.1, unit: "℃" },
      {
        key: "sp",
        name: "室温の設定値",
        table: "holding_register",
        number: 5,
        raw: 260,
        scale: 0.1,
        unit: "℃",
      },
      {
        key: "run",
        name: "ファンの運転状態",
        table: "discrete_input",
        number: 3,
        raw: 1,
        states: ["停止", "運転"],
      },
      { key: "cmd", name: "ファンの運転指令", table: "coil", number: 1, raw: 1, states: ["停止", "運転"] },
    ],
  },
  {
    id: "3-2-b",
    device: "ポンプの制御盤 P-1",
    points: [
      { key: "pv", name: "吐出圧力", table: "input_register", number: 7, raw: 352, scale: 1, unit: "kPa" },
      {
        key: "sp",
        name: "圧力の設定値",
        table: "holding_register",
        number: 7,
        raw: 350,
        scale: 1,
        unit: "kPa",
      },
      {
        key: "flt",
        name: "ポンプの故障",
        table: "discrete_input",
        number: 4,
        raw: 0,
        states: ["なし", "あり"],
      },
      { key: "cmd", name: "ポンプの運転指令", table: "coil", number: 2, raw: 1, states: ["停止", "運転"] },
    ],
  },
  {
    id: "3-2-h",
    holdout: true,
    device: "冷凍機 R-1",
    points: [
      {
        key: "lwt",
        name: "冷水出口温度",
        table: "input_register",
        number: 2,
        raw: 72,
        scale: 0.1,
        unit: "℃",
      },
      {
        key: "sp",
        name: "冷水温度の設定値",
        table: "holding_register",
        number: 2,
        raw: 70,
        scale: 0.1,
        unit: "℃",
      },
      { key: "run", name: "運転状態", table: "discrete_input", number: 1, raw: 1, states: ["停止", "運転"] },
      { key: "cmd", name: "運転指令", table: "coil", number: 1, raw: 1, states: ["停止", "運転"] },
    ],
  },
];

/** The device's tables as the engine reads them. */
export function deviceMap(v: Pick<MbTableVariant, "points">): ModbusDeviceMap {
  const m: Partial<Record<ModbusTable, Record<number, number>>> = {};
  for (const p of v.points) m[p.table] = { ...(m[p.table] ?? {}), [p.number]: p.raw };
  return m;
}

/** A scaled reading with the scale's decimal places, as a display shows it (260 × 0.1 → 「26.0」). */
export function scaledText(raw: number, scale: number): string {
  const places = String(scale).split(".")[1]?.length ?? 0;
  return applyScale(raw, scale).toFixed(places);
}

/** A point's value as the screen shows it: 「12.3℃」 or 「1（運転）」. */
export function reading(p: MbPoint, raw = p.raw): string {
  if (isRegisterTable(p.table)) return `${scaledText(raw, p.scale ?? 1)}${p.unit ?? ""}`;
  return `${raw}（${p.states?.[raw] ?? ""}）`;
}

const pointAt = (v: MbTableVariant, table: ModbusTable, number: number) =>
  v.points.find((p) => p.table === table && p.number === number);

/** The point the 予想 asks about: the first card (an input register). */
const askOf = (v: MbTableVariant) => v.points[0] as MbPoint;

export function mbtableVars(v: MbTableVariant): Record<string, string> {
  const ask = askOf(v);
  return {
    device: v.device,
    point: ask.name,
    fc_input: fcText(readFunctionCode("input_register")),
    fc_holding: fcText(readFunctionCode("holding_register")),
  };
}

export interface MbTableProgress {
  /** Keys of the points read with the right function code, in order. */
  done: string[];
  current: MbPoint | null;
  /** The last read: which card, the function code and the device's reply. */
  last: { point: MbPoint; fc: ReadFunctionCode; reply: ModbusReply; right: boolean } | null;
  finished: boolean;
}

const isFc = (x: unknown): x is ReadFunctionCode => x === 1 || x === 2 || x === 3 || x === 4;

/** The cards in order; only a read of the card being asked counts (payloads read defensively). */
export function mbtableProgress(
  actions: readonly Record<string, unknown>[],
  v: MbTableVariant,
): MbTableProgress {
  const done: string[] = [];
  let last: MbTableProgress["last"] = null;
  const map = deviceMap(v);
  const currentOf = () => v.points.find((p) => !done.includes(p.key)) ?? null;
  for (const a of actions) {
    const current = currentOf();
    if (!current || a.action !== "read" || a.card !== current.key || !isFc(a.fc)) continue;
    const reply = modbusRead(map, a.fc, current.number - 1);
    const right = a.fc === readFunctionCode(current.table);
    if (right) done.push(current.key);
    last = { point: current, fc: a.fc, reply, right };
  }
  const current = currentOf();
  return { done, current, last, finished: current === null };
}

/** The request as one line: 「機能コード 04・アドレス 4」. */
export const requestText = (fc: number, address: number): string =>
  `機能コード ${fcText(fc)}・アドレス ${address}`;

/** What each table is for, said once its point is read right. */
const TABLE_NOTE: Record<ModbusTable, string> = {
  input_register: "入力レジスタは、測った値などを入れる、読むだけの表です。",
  holding_register: "保持レジスタは、設定値などを入れる、書き込みもできる表です。",
  discrete_input: "入力ビットは、運転状態などの 0か1 を入れる、読むだけの表です。",
  coil: "コイルは、運転の指令などの 0か1 を入れる、書き込みもできる表です。",
};

/** The reply line, from the engine's reply (the same text the sheet shows). */
export function replyText(v: MbTableVariant, last: NonNullable<MbTableProgress["last"]>): string {
  const { point, reply, right } = last;
  if (reply.kind === "exception")
    return `例外応答が返りました（機能コード ${hexByte(reply.functionCode)}・例外コード ${fcText(reply.code)} ILLEGAL DATA ADDRESS）。${TABLE_NAME[tableOfFunctionCode(last.fc)]}に ${point.number}番がありません。もう一度選びましょう。`;
  const got = pointAt(v, reply.table, reply.number);
  if (right)
    return `そうです。${point.name}の値 ${reading(point, reply.value)} が返りました。${TABLE_NOTE[point.table]}`;
  return `値は返りましたが、${TABLE_NAME[reply.table]}の ${reply.number}番（${got?.name ?? "別の点"}）の ${got ? reading(got, reply.value) : reply.value} です。例外が出ないので、気づきにくい誤りです。もう一度選びましょう。`;
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const MBTABLE_WORDS: readonly [string, string][] = [
  ["コイル", "0か1の1ビットを入れる表です。読み書きできます。"],
  ["入力ビット", "0か1の1ビットを入れる表です。読むだけです（英語では Discrete Inputs）。"],
  ["入力レジスタ", "16ビットの整数を入れる表です。読むだけです。"],
  ["保持レジスタ", "16ビットの整数を入れる表です。読み書きできます。"],
  ["機能コード", "要求の初めに書く、何をしてほしいかを表す番号です。"],
];

/** Shown when all four points are read (the 用語's word appears in 触る first, L-013). */
export const MBTABLE_DONE =
  "表ごとに、読む機能コードが決まっています。コイルと保持レジスタは書き込みもできる表ですが、ゲートウェイが使うのは読む機能コードの 01〜04 です。";

/** The register_kind of the product's points.csv for each table. */
export const REGISTER_KIND: Record<ModbusTable, string> = {
  coil: "coil",
  discrete_input: "discrete_input",
  input_register: "input_register",
  holding_register: "holding_register",
};

/** The line shown for a point once it is read right. */
export const doneLine = (p: MbPoint): string => {
  const fc = readFunctionCode(p.table);
  return `機能コード ${fcText(fc)}（${FC_NAME[fc]}）。points.csv の register_kind は ${REGISTER_KIND[p.table]}`;
};

/**
 * The 触る screen as text for `npm run sheet`: ことば, the device's points and what the
 * screen says for each pick (from the same functions the screen uses).
 */
export function mbtableSheetTouch(v: MbTableVariant): string {
  const lines: string[] = [];
  for (const [i, p] of v.points.entries()) {
    const picks = READ_FCS.map((fc) => {
      const reply = modbusRead(deviceMap(v), fc, p.number - 1);
      const right = fc === readFunctionCode(p.table);
      return `   - ${fcText(fc)} を選ぶと: 「${replyText(v, { point: p, fc, reply, right })}」`;
    });
    lines.push(`${i + 1}. ${p.name}（${TABLE_NAME[p.table]} ${p.number}番）`, ...picks);
  }
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...MBTABLE_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `機器: ${v.device}。4つの点のカードが1枚ずつ出ます。カードには点の名前と「表」「番号」が書かれています。機能コードのボタン（${READ_FCS.map((fc) => `${fcText(fc)} ${FC_NAME[fc]}`).join("・")}）を押すと、要求（機能コードとアドレス）と、機器の返事が出ます。合うと次のカードへ進み、違うときは同じカードで選び直します。`,
    "",
    ...lines,
    "",
    `4つとも読むと: 「4つの点を、それぞれの表の機能コードで読みました。${MBTABLE_DONE}」 各点の欄には「${doneLine(v.points[0] as MbPoint)}」のように出ます。`,
  ].join("\n");
}
