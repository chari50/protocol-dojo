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
      {
        key: "cmd",
        name: "ファンの運転指令",
        table: "coil",
        number: 1,
        raw: 1,
        states: ["停止指令", "運転指令"],
      },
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
      {
        key: "cmd",
        name: "ポンプの運転指令",
        table: "coil",
        number: 2,
        raw: 1,
        states: ["停止指令", "運転指令"],
      },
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
      { key: "cmd", name: "運転指令", table: "coil", number: 1, raw: 1, states: ["停止指令", "運転指令"] },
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

/** A point's value as the device returns it, with the reading: 「123（×0.1 で 12.3℃）」 or 「1（運転）」. */
export function reading(p: MbPoint, raw = p.raw): string {
  if (!isRegisterTable(p.table)) return `${raw}（${p.states?.[raw] ?? ""}）`;
  const scale = p.scale ?? 1;
  const unit = p.unit ?? "";
  return scale === 1 ? `${raw}（${raw}${unit}）` : `${raw}（×${scale} で ${scaledText(raw, scale)}${unit}）`;
}

const pointAt = (v: MbTableVariant, table: ModbusTable, number: number) =>
  v.points.find((p) => p.table === table && p.number === number);

/** The point the 予想 asks about: the first card (an input register). */
const askOf = (v: MbTableVariant) => v.points[0] as MbPoint;

/**
 * The AI's setting the first card starts from: the input register read with the holding
 * registers' function code (the mistake of the 確認). Everyone reads it once first, so
 * everyone sees a value come back from another point without an exception.
 */
export const AI_FC: ReadFunctionCode = readFunctionCode("holding_register");

export function mbtableVars(v: MbTableVariant): Record<string, string> {
  const ask = askOf(v);
  return {
    device: v.device,
    point: ask.name,
    fc_input: fcText(readFunctionCode("input_register")),
    fc_holding: fcText(readFunctionCode("holding_register")),
  };
}

export interface MbTableRead {
  point: MbPoint;
  fc: ReadFunctionCode;
  reply: ModbusReply;
  right: boolean;
  /** The read of the AI's setting on the first card. */
  ai?: boolean;
}

export interface MbTableProgress {
  /** Keys of the points read with the right function code, in order. */
  done: string[];
  current: MbPoint | null;
  /** The first card's AI setting has been read (until then, only that read counts). */
  aiRead: boolean;
  /** The last read: which card, the function code and the device's reply. */
  last: MbTableRead | null;
  finished: boolean;
}

const isFc = (x: unknown): x is ReadFunctionCode => x === 1 || x === 2 || x === 3 || x === 4;

/** The cards in order; only a read of the card being asked counts (payloads read defensively). */
export function mbtableProgress(
  actions: readonly Record<string, unknown>[],
  v: MbTableVariant,
): MbTableProgress {
  const done: string[] = [];
  let aiRead = false;
  let last: MbTableProgress["last"] = null;
  const map = deviceMap(v);
  const currentOf = () => v.points.find((p) => !done.includes(p.key)) ?? null;
  for (const a of actions) {
    const current = currentOf();
    if (!current || a.action !== "read" || a.card !== current.key || !isFc(a.fc)) continue;
    const reply = modbusRead(map, a.fc, current.number - 1);
    if (!aiRead) {
      if (a.fc !== AI_FC || current !== v.points[0]) continue;
      aiRead = true;
      last = { point: current, fc: a.fc, reply, right: false, ai: true };
      continue;
    }
    const right = a.fc === readFunctionCode(current.table);
    if (right) done.push(current.key);
    last = { point: current, fc: a.fc, reply, right };
  }
  const current = currentOf();
  return { done, current, aiRead, last, finished: current === null };
}

/** The request as one line: 「機能コード 04・アドレス 4（表の中の 5番）」. */
export const requestText = (fc: number, p: Pick<MbPoint, "number">): string =>
  `機能コード ${fcText(fc)}・アドレス ${p.number - 1}（表の中の ${p.number}番）`;

/** What each table is for, said once its point is read right. */
const TABLE_NOTE: Record<ModbusTable, string> = {
  input_register: "入力レジスタは、測った値などを入れる、読むだけの表です。",
  holding_register: "保持レジスタは、設定値などを入れる、書き込みもできる表です。",
  discrete_input: "入力ビットは、運転状態などの 0か1 を入れる、読むだけの表です。",
  coil: "コイルは、運転の指令などの 0か1 を入れる、書き込みもできる表です。",
};

/** 「04（Read Input Registers）」 */
export const fcWithName = (fc: ReadFunctionCode): string => `${fcText(fc)}（${FC_NAME[fc]}）`;

/** The reply line, from the engine's reply (the same text the sheet shows). */
export function replyText(v: MbTableVariant, last: MbTableRead): string {
  const { point, reply, right, fc } = last;
  const table = tableOfFunctionCode(fc);
  if (reply.kind === "exception")
    return `例外応答が返りました（${fcText(fc)} に 0x80 を足した ${hexByte(reply.functionCode)}・例外コード ${fcText(reply.code)}：この機器で使えないアドレス、ILLEGAL DATA ADDRESS）。${fcWithName(fc)} は${TABLE_NAME[table]}を読みますが、この機器の${TABLE_NAME[table]}に ${point.number}番はありません。もう一度選びましょう。`;
  const got = pointAt(v, reply.table, reply.number);
  if (right)
    return `そうです。${fcWithName(fc)} で、${point.name}の値 ${reading(point, reply.value)} が返りました。${TABLE_NOTE[point.table]}`;
  const head = last.ai
    ? `AIの設定の ${fcWithName(fc)} で読むと、値は返りました。でも、`
    : "値は返りましたが、";
  return `${head}表を別々に持つこの機器では、${fcText(fc)} は${TABLE_NAME[reply.table]}を読むので、${TABLE_NAME[reply.table]}の ${reply.number}番（${got?.name ?? "別の点"}）の値 ${got ? reading(got, reply.value) : reply.value} です。例外が出ないので、気づきにくい誤りです。${last.ai ? "正しい機能コードを選び直しましょう。" : "もう一度選びましょう。"}`;
}

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const MBTABLE_WORDS: readonly [string, string][] = [
  ["コイル", "0か1の1ビットを入れる表です。読み書きできます。"],
  ["入力ビット", "0か1の1ビットを入れる表です。読むだけです（英語では Discrete Inputs）。"],
  ["入力レジスタ", "16ビットの値を入れる表です。読むだけです。"],
  ["保持レジスタ", "16ビットの値を入れる表です。読み書きできます。"],
  ["機能コード", "要求の中で、何をしてほしいか（どの表を読むか、など）を表す番号です。"],
  [
    "例外応答",
    "要求に答えられないときの返事です（2-6）。機能コードに 0x80（16進数の 80）を足した番号と、理由を表す例外コードが返ります。",
  ],
];

/** Shown when all four points are read (the 用語's word appears in 触る first, L-013). */
export const MBTABLE_DONE =
  "表ごとに、読む機能コードが決まっています。コイルと保持レジスタは書き込みもできる表ですが、ゲートウェイが使うのは読む機能コードの 01〜04 です。このあとの「この製品」は、ゲートウェイの facility-point-gateway です。読む点は points.csv に1行ずつ書き、表は register_kind の列で選びます。";

/** The register_kind of the product's points.csv for each table. */
export const REGISTER_KIND: Record<ModbusTable, string> = {
  coil: "coil",
  discrete_input: "discrete_input",
  input_register: "input_register",
  holding_register: "holding_register",
};

/** The line shown for a point once it is read right. */
export const doneLine = (p: MbPoint): string =>
  `機能コード ${fcWithName(readFunctionCode(p.table))}。points.csv の register_kind は ${REGISTER_KIND[p.table]}`;

/** The first card's line before the AI's setting is read. */
export const aiAsk = (p: MbPoint): string =>
  `AIの設定は ${fcText(AI_FC)} です。まず、その設定のまま${p.name}を読んでみましょう。`;

/**
 * The 触る screen as text for `npm run sheet`: ことば, the device's points and what the
 * screen says for each pick, each reply after the request line it follows (from the same
 * functions the screen uses).
 */
export function mbtableSheetTouch(v: MbTableVariant): string {
  const map = deviceMap(v);
  const lines: string[] = [];
  const say = (p: MbPoint, fc: ReadFunctionCode, ai = false) => {
    const reply = modbusRead(map, fc, p.number - 1);
    const right = !ai && fc === readFunctionCode(p.table);
    return `要求: ${requestText(fc, p)} → 「${replyText(v, { point: p, fc, reply, right, ai })}」`;
  };
  for (const [i, p] of v.points.entries()) {
    lines.push(`${i + 1}. ${p.name}（${TABLE_NAME[p.table]} ${p.number}番）`);
    if (i === 0)
      lines.push(
        `   - 最初は「${aiAsk(p)}」とだけ出て、ボタンは「${fcText(AI_FC)} で読む」の1つです。押すと: ${say(p, AI_FC, true)}`,
      );
    for (const fc of READ_FCS) lines.push(`   - ${fcText(fc)} を選ぶと: ${say(p, fc)}`);
  }
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...MBTABLE_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `機器: ${v.device}。4つの点のカードが1枚ずつ出ます。カードには点の名前と「表」「番号」が書かれています。機能コードのボタンは番号だけ（${READ_FCS.map(fcText).join("・")}）で、英語の名前は返事の中で出ます。押すと、要求（機能コードとアドレス）と、機器の返事が出ます。合うと次のカードへ進み、違うときは同じカードで選び直します。`,
    "",
    ...lines,
    "",
    `4つとも読むと: 「4つの点を、それぞれの表の機能コードで読みました。${MBTABLE_DONE}」`,
    "",
    "「読めた点」の欄（読めた点から順に出ます）:",
    ...v.points.map((p) => `- ${p.name}（${TABLE_NAME[p.table]}）: ${doneLine(p)}`),
  ].join("\n");
}
