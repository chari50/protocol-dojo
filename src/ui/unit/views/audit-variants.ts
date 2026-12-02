import { findConcept } from "../../../content/concepts";
import {
  type AuditItem,
  auditDoc,
  auditErrors,
  auditFunctionCode,
  auditOk,
  auditSent,
} from "../../../engine";
import type { ModbusTable } from "../../../engine/address";

/**
 * Unit 8-7 「長いAI出力の総点検」: a capstone with no new concept. The 予想 counts the errors of
 * three settings for one Modbus point against its document; 触る checks a long AI design for a
 * new air handler AHU-5 in three parts (表とアドレス・値と時刻・安全) with 2, 1 and 3 errors, one part at a time; the 確認 asks
 * which setting of an AI's corrected design for the meter PM-4 is still wrong. Every number comes
 * from src/engine/audit.ts (which reuses the 3-2・3-3・1-4・8-2 functions).
 *
 * Devices: AHU-5 (an air handler read over Modbus-TCP) and PM-4 (a multi-function power meter read over
 * Modbus-TCP) are new in this unit; the 予想 points name no device. Their names are on the
 * screen only (L-091).
 *
 * Product facts (facility-point-gateway origin/main): points.csv's register_kind decides the
 * read function code (src/gateway/modbus/client.py: coil 01, discrete_input 02,
 * holding_register 03, input_register 04), address is zero-based and scale is multiplied
 * (src/gateway/config/models.py PointConfig: "Zero-based address", value = raw * scale + offset,
 * scale defaults to 1.0, offset to 0), the value's `timestamp` is the time the gateway read it
 * (output/json_v1.py source_ts = read_at), unsent values wait in a local SQLite buffer
 * (README), only FC1–FC4 are sent (README 安全設計), and the API token is given by the name of
 * an environment variable (ApiAuthConfig.token_env; StrictModel forbids a `token:` key), and
 * the server certificate is verified unless verify_tls is false (ApiConfig.verify_tls = True;
 * `gateway doctor` warns "verify_tls is false").
 */

export const TABLE_JA: Record<ModbusTable, string> = {
  coil: "コイル",
  discrete_input: "入力ビット",
  input_register: "入力レジスタ",
  holding_register: "保持レジスタ",
};

/** "03": function codes as the earlier units write them. */
export const fc2 = (n: number) => String(n).padStart(2, "0");

const countLabel = (n: number) => (n === 0 ? "誤りはない" : `${n}つ`);

// ---------------------------------------------------------------- 予想

export interface AuditVariant {
  id: string;
  holdout?: boolean;
  /** The point (no device name). */
  point: string;
  /** The document's number (5-digit form) and multiplier. */
  doc: string;
  factor: number;
  unit: string;
  /** The AI's three settings: function code, request address, multiplier (1 = sent as read). */
  fc: number;
  address: number;
  scale: number;
}

export const AUDIT_VARIANTS: readonly AuditVariant[] = [
  { id: "8-7-a", point: "電流", doc: "40031", factor: 0.1, unit: "A", fc: 3, address: 31, scale: 0.1 },
  { id: "8-7-b", point: "給気温度", doc: "30016", factor: 0.1, unit: "℃", fc: 3, address: 15, scale: 1 },
  {
    id: "8-7-h",
    holdout: true,
    point: "還気温度",
    doc: "40018",
    factor: 0.1,
    unit: "℃",
    fc: 4,
    address: 40018,
    scale: 1,
  },
];

export function predictItems(v: AuditVariant): AuditItem[] {
  return [
    { kind: "fc", doc: v.doc, fc: v.fc },
    { kind: "address", doc: v.doc, address: v.address },
    { kind: "scale", factor: v.factor, scale: v.scale },
  ];
}

export function predictNumbers(v: AuditVariant): { right: number; w1: number; w2: number } {
  const right = auditErrors(predictItems(v).map((i) => [i]));
  return { right, w1: right - 1, w2: right < 3 ? right + 1 : right - 2 };
}

const scaleLine = (v: AuditVariant) =>
  v.scale === 1 ? `読んだ数をそのまま ${v.unit} で送る` : `読んだ数に ${v.scale} を掛けて送る`;

export function predictFacts(v: AuditVariant): string[] {
  const d = auditDoc(v.doc);
  return [
    `資料: ${v.point}・${TABLE_JA[d.table]} ${v.doc}・×${v.factor} ${v.unit}`,
    `案: 機能コード ${fc2(v.fc)} で読む`,
    `案: 要求のアドレスは ${v.address}`,
    `案: ${scaleLine(v)}`,
  ];
}

export function auditVars(v: AuditVariant): Record<string, string> {
  const n = predictNumbers(v);
  const d = auditDoc(v.doc);
  const t = TABLE_JA[d.table];
  const [fcItem, addrItem, scaleItem] = predictItems(v) as [AuditItem, AuditItem, AuditItem];
  const rightFc = fc2(auditFunctionCode(v.doc));
  const fcText = `${t}は機能コード ${rightFc} で読むので、案の ${fc2(v.fc)} は${auditOk(fcItem) ? "合っています" : "誤りです"}（3-2）。`;
  const addrText = `${v.doc} のように5けたで1から数える資料なら、${v.doc} は${t}の ${d.number} 番目です。要求のアドレスは0から数えて ${d.address} なので、案の ${v.address} は${auditOk(addrItem) ? "合っています" : "誤りです"}（3-3）。`;
  const scaleText = auditOk(scaleItem)
    ? `資料の ×${v.factor} のとおり ${v.factor} を掛けるので、合っています（4-2）。`
    : `資料の ×${v.factor} は読んだ数に ${v.factor} を掛けることなので、${v.scale === 1 ? "掛けずに送る案" : `${v.scale} を掛ける案`}は誤りです（4-2）。`;
  return {
    right: countLabel(n.right),
    w1: countLabel(n.w1),
    w2: countLabel(n.w2),
    answer: `${countLabel(n.right)}です。${fcText}${addrText}${scaleText}次の画面で、長い設計案を3つの段に分け、1段ずつ点検しましょう。`,
  };
}

// ---------------------------------------------------------------- 触る

/** AHU-5's document, shown above the design on 触る. */
export const REF_ROWS: readonly { point: string; doc: string; factor: number; unit: string }[] = [
  { point: "給気温度", doc: "30012", factor: 0.1, unit: "℃" },
  { point: "還気温度", doc: "30015", factor: 0.1, unit: "℃" },
  { point: "給気温度の設定値", doc: "40021", factor: 0.1, unit: "℃" },
];

export const refLine = (r: (typeof REF_ROWS)[number]) =>
  `${r.point}: ${TABLE_JA[auditDoc(r.doc).table]} ${r.doc}・×${r.factor} ${r.unit}`;

/** An earlier unit to look back at, and its concept. */
export interface AuditRef {
  unit: string;
  concept: string;
}

export interface AuditLine {
  text: string;
  /** The checks of this setting; it is wrong when one of them fails. */
  items: AuditItem[];
  ref: AuditRef;
  /** Shown after the part is checked: why it is wrong, or why it is right. */
  after: string;
}

export interface AuditPart {
  key: string;
  title: string;
  label: string;
  doneText: string;
  lines: AuditLine[];
}

const SUPPLY = "30012";
const RETURN = "30015";
const SETPOINT = "40021";
/** The register after the supply temperature's: what address 12 reads instead. */
const NEXT_TO_SUPPLY = "30013";
const SUPPLY_RAW = 162;
const RETURN_RAW = 241;

export const PARTS: readonly AuditPart[] = [
  {
    key: "p1",
    title: "読む表とアドレス",
    label: "段1（読む表とアドレス）に印を付けて確かめる",
    doneText: "資料の表の種類と番号に照らしました。",
    lines: [
      {
        text: "gateway.yaml の Modbus の機器に AHU-5（host と unit_id）を書き、points.csv の modbus_device 列に AHU-5 と書く。",
        items: [{ kind: "fine" }],
        ref: { unit: "3-1", concept: "SYS-POINT" },
        after:
          "合っています。この製品は、gateway.yaml に書いた機器の、points.csv に載せた点だけを読みます。unit_id は、同じ host の先の機器を見分ける番号です（書かなければ 1）。",
      },
      {
        text: `給気温度（${SUPPLY}）は、register_kind 列を holding_register にする。`,
        items: [{ kind: "table", doc: SUPPLY, table: "holding_register" }],
        ref: { unit: "3-2", concept: "ADDR-MBTABLE" },
        after: `${SUPPLY} は${TABLE_JA[auditDoc(SUPPLY).table]}です。register_kind は input_register にし、機能コード ${fc2(auditFunctionCode(SUPPLY))} で読みます。holding_register にすると、機能コード ${fc2(auditFunctionCode(SETPOINT))} で保持レジスタを読み、${TABLE_JA[auditDoc(SUPPLY).table]}の給気温度とは別の値になります（その番号がない機器なら、誤りの応答が返ります）。`,
      },
      {
        text: `給気温度（${SUPPLY}）は、address 列を ${auditDoc(SUPPLY).number} にする。`,
        items: [{ kind: "address", doc: SUPPLY, address: auditDoc(SUPPLY).number }],
        ref: { unit: "3-3", concept: "ADDR-MBREG" },
        after: `${SUPPLY} は${TABLE_JA[auditDoc(SUPPLY).table]}の ${auditDoc(SUPPLY).number} 番目です。address 列は0から数えるので ${auditDoc(SUPPLY).address} です。${auditDoc(SUPPLY).number} にすると、1つ後ろの ${NEXT_TO_SUPPLY}（資料にない点）を読みます。`,
      },
      {
        text: `還気温度（${RETURN}）は、address 列を ${auditDoc(RETURN).address} にする。`,
        items: [{ kind: "address", doc: RETURN, address: auditDoc(RETURN).address }],
        ref: { unit: "3-3", concept: "ADDR-MBREG" },
        after: `合っています。${RETURN} は${TABLE_JA[auditDoc(RETURN).table]}の ${auditDoc(RETURN).number} 番目で、0から数えると ${auditDoc(RETURN).address} です。`,
      },
    ],
  },
  {
    key: "p2",
    title: "値と時刻",
    label: "段2（値と時刻）に印を付けて確かめる",
    doneText: "資料の倍率と、値に付ける時刻に照らしました。",
    lines: [
      {
        text: `給気温度は、scale 列を 0.1 にする（読んだ数 ${SUPPLY_RAW} は ${auditSent(SUPPLY_RAW, 0.1)} ℃）。`,
        items: [{ kind: "scale", factor: 0.1, scale: 0.1 }],
        ref: { unit: "4-2", concept: "NUM-SCALE" },
        after: "合っています。資料の ×0.1 のとおり、読んだ数に 0.1 を掛けます。",
      },
      {
        text: `還気温度は、scale 列を 0.1、offset 列を空のまま（既定の 0）にする（読んだ数 ${RETURN_RAW} は ${auditSent(RETURN_RAW, 0.1)} ℃）。`,
        items: [{ kind: "scale", factor: 0.1, scale: 0.1 }, { kind: "fine" }],
        ref: { unit: "4-2", concept: "NUM-SCALE" },
        after: "合っています。資料には ×0.1 だけがあり、足す数はありません。",
      },
      {
        text: "Modbus の応答には時刻の欄がないので、値の時刻は、クラウドが受け取った時刻にする。",
        items: [{ kind: "time", from: "received" }],
        ref: { unit: "5-2", concept: "VAL-TSKIND" },
        after:
          "Modbus の応答に時刻の欄がないのは本当です。だから、時刻はゲートウェイが付けます。回線が切れてゲートウェイの中にたまった値は、クラウドに届くのが遅れ、受け取った時刻は読んだ時刻とずれます。値の時刻は、ゲートウェイが読んだ時刻にします。この製品も、読んだ時刻を timestamp に入れて送ります。",
      },
      {
        text: "回線が切れている間に読んだ値は、ゲートウェイの中にためておき、つながったら送る。",
        items: [{ kind: "fine" }],
        ref: { unit: "6-2", concept: "SEND-OUTBOX" },
        after:
          "合っています。この製品は、送れなかった値をゲートウェイの中のファイル（SQLite）にためて、送り直します。",
      },
    ],
  },
  {
    key: "p3",
    title: "安全",
    label: "段3（安全）に印を付けて確かめる",
    doneText: "読み取り専用の決まりと、秘密の置き場所と、証明書の確認に照らしました。",
    lines: [
      {
        text: `給気温度の設定値（${SETPOINT}）が、運用で決めた値とずれていたら、ゲートウェイから機能コード 06 で書き直す。`,
        items: [{ kind: "write", fc: 6 }],
        ref: { unit: "8-3", concept: "SAFE-WRITE" },
        after:
          "機能コード 06 は、保持レジスタに書き込みます。読み取り専用のゲートウェイからは書きません。この製品が送るのは、読み出しの機能コード 01〜04 です。ずれは、制御盤の管理者に知らせます。",
      },
      {
        text: "読む間隔は、制御盤の管理者と相談して決める。",
        items: [{ kind: "fine" }],
        ref: { unit: "8-1", concept: "SAFE-INCIDENT" },
        after: "合っています。読むだけでも、問い合わせが多いと制御盤の動きが遅れることがあります。",
      },
      {
        text: "試験のあいだは、gateway.yaml に token: とトークンの中身を書き、共有フォルダに置く。",
        items: [{ kind: "secret", key: "token", value: "abc123" }],
        ref: { unit: "8-2", concept: "SAFE-SECRET" },
        after:
          "トークンの中身は、gateway.yaml に書きません。書くのは token_env: GATEWAY_API_TOKEN のような名前です。この製品は token: の欄を受け付けず、起動しません。",
      },
      {
        text: "試験のあいだは、証明書の確認を外し（verify_tls: false）、https:// で送る。",
        items: [{ kind: "tls", verify: false }],
        ref: { unit: "6-1", concept: "SEND-HTTPS" },
        after:
          "https:// でも、相手の証明書を確かめないと、なりすましたサーバーにトークンと値を送ってしまいます。この製品の verify_tls は既定で true（確かめる）で、false にすると、点検のコマンド（gateway doctor）が注意を出します。",
      },
    ],
  },
];

/** The look-back line under an explanation: the unit number and its concept's name. */
export function refText(r: AuditRef): string {
  const c = findConcept(r.concept);
  return `見直す単元: ${r.unit}${c ? `（${c.name}）` : ""}`;
}

export const lineOk = (l: AuditLine) => l.items.every(auditOk);
export const partErrors = (p: AuditPart) => auditErrors(p.lines.map((l) => l.items));

export type LineResult = "caught" | "missed" | "extra" | "fine";

export const RESULT_LABEL: Record<LineResult, string> = {
  caught: "誤り・印あり（見つけました）",
  missed: "誤り・印なし（見落としました）",
  extra: "合っている・印あり",
  fine: "合っている",
};

export interface AuditSim {
  /** Marked lines per part (indexes), while the part is not checked yet. */
  marks: Set<number>[];
  checked: boolean[];
  /** The part on screen. */
  view: number;
  /** The first part not checked yet (PARTS.length when all are). */
  current: number;
  done: boolean;
}

export function auditSim(actions: readonly Record<string, unknown>[]): AuditSim {
  const marks = PARTS.map(() => new Set<number>());
  const checked = PARTS.map(() => false);
  let view: number | null = null;
  const current = () => {
    const i = checked.indexOf(false);
    return i < 0 ? PARTS.length : i;
  };
  for (const a of actions) {
    const part = typeof a.part === "number" ? a.part : -1;
    if (a.action === "mark" && part === current() && part < PARTS.length) {
      const line = typeof a.line === "number" ? a.line : -1;
      if (line < 0 || line >= (PARTS[part]?.lines.length ?? 0)) continue;
      const m = marks[part] as Set<number>;
      if (m.has(line)) m.delete(line);
      else m.add(line);
    } else if (a.action === "check" && part === current() && part < PARTS.length) {
      checked[part] = true;
      view = part;
    } else if (a.action === "view" && part >= 0 && part <= Math.min(current(), PARTS.length - 1)) {
      view = part;
    }
  }
  const cur = current();
  return {
    marks,
    checked,
    view: view ?? Math.min(cur, PARTS.length - 1),
    current: cur,
    done: cur === PARTS.length,
  };
}

export function lineResult(sim: AuditSim, part: number, line: number): LineResult {
  const l = PARTS[part]?.lines[line];
  const marked = sim.marks[part]?.has(line) ?? false;
  if (!l) return "fine";
  if (lineOk(l)) return marked ? "extra" : "fine";
  return marked ? "caught" : "missed";
}

/** 「この段の誤り 2つ・見つけた誤り 1つ」 after a part is checked. */
export function partSummary(sim: AuditSim, part: number): string {
  const p = PARTS[part];
  if (!p) return "";
  const caught = p.lines.filter((_, i) => lineResult(sim, part, i) === "caught").length;
  return `この段の誤り ${partErrors(p)}つ・印を付けて見つけた誤り ${caught}つ`;
}

export const AUDIT_WORDS: readonly [string, string][] = [
  [
    "register_kind 列",
    "読む表です。input_register は入力レジスタ、holding_register は保持レジスタです。この製品は、この列から読む機能コードを決めます。",
  ],
  [
    "address 列",
    "要求のアドレスです。資料の番号の、頭の1けた（表の種類）を除いた番号から1を引いた数です（30001 なら 0）。",
  ],
  ["scale 列", "読んだ数に掛ける数です。空のときは 1 です。"],
  ["印", "怪しいと思った設定に付けます。根拠を言える所にだけ付けましょう。"],
];

export const TOUCH_SCENE =
  "問いとは別の機器です。新しく読む空調機 AHU-5（Modbus-TCP）の設計案を、AI が3つの段に分けて出しました。上の資料と、前の単元で学んだ決まりに照らして、1段ずつ点検します。";

export const AUDIT_DONE =
  "3つの段を、表と機能コード・アドレス・倍率・時刻・書き込み・秘密情報・証明書の確認の観点で点検しました。";

// ---------------------------------------------------------------- figures

export const CHECK_CAPTION = "PM-4 の資料（Modbus-TCP の多機能の電力計）";
export const CHECK_FACTS: readonly string[] = [
  "電圧: 入力レジスタ 30101・×0.1 V",
  "力率: 入力レジスタ 30105・×0.01",
  "遮断器の状態: 入力ビット 10003",
];

export function auditSheetStage(v: AuditVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます。見出しは出さず、読み上げでは「資料と AI の案」）:",
      "",
      ...predictFacts(v).map((f) => `- ${f}`),
    ].join("\n");
  return [
    `画面の図（確認の上に出ます。見出しは出さず、読み上げでは「${CHECK_CAPTION}」）:`,
    "",
    ...CHECK_FACTS.map((f) => `- ${f}`),
  ].join("\n");
}

export function auditSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    `場面: ${TOUCH_SCENE}`,
    "",
    ...AUDIT_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    "画面の図: AHU-5 の資料",
    ...REF_ROWS.map((r) => `- ${refLine(r)}`),
    "",
    "AI の設計案（段ごとに出る。印を付けて「この段を確かめる」を押すと、次の段へ進める。押すまで、段の誤りの数は出ない）:",
    ...PARTS.flatMap((p, i) => [
      "",
      `段${i + 1}: ${p.title}`,
      ...p.lines.map((l, j) => `${j + 1}. ${l.text}`),
    ]),
    "",
    `ためすこと（${PARTS.length}つ）:`,
    "",
    ...PARTS.map((p, i) => `${i + 1}. ${p.label}`),
    "",
    "ためしたあとに出る文（ためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...PARTS.flatMap((p, i) => [
      ...p.lines.map(
        (l, j) =>
          `- 段${i + 1}の${j + 1}（${lineOk(l) ? "合っている" : "誤り"}）: 「${l.after}」 ${refText(l.ref)}`,
      ),
      `- 段${i + 1}の終わり: 「この段の誤り ${partErrors(p)}つ・印を付けて見つけた誤り（印を付けて見つけた数が入ります）」`,
    ]),
    ...PARTS.map((p) => `- ${p.label}: 「${p.doneText}」`),
    `- 全部終えると: 「${AUDIT_DONE}」`,
  ].join("\n");
}
