import {
  type GetOutcome,
  instanceSuffix,
  oidText,
  snmpGet,
  UPS_BATTERY_BRANCH,
  UPS_IP,
  UPS_OUTPUT_BRANCH,
  UPS1_AGENT,
  upsObject,
} from "../../../engine";

/**
 * Unit 3-8 「UPS の値を OID で指す」: UPS-1 (192.0.2.40, as 1-7's data) answers Get as RFC 3416
 * §4.2.1 says. The learner picks an item of the tree (RFC 1628's UPS objects), the part added
 * after the object's number, and sends Get. sysUpTime (the 確認's object) is not on 触る, and
 * the term's word (MIB) is written nowhere before the 用語 step (L-055・L-117).
 */

// ---------------------------------------------------------------- 予想

export interface OidVariant {
  id: string;
  holdout?: boolean;
  /** Which output phase (the row index of the output table, RFC 1628's output line). */
  line: number;
  /** The column read. */
  column: "upsOutputVoltage" | "upsOutputPower";
}

export const COLUMN_JA: Readonly<Record<OidVariant["column"], string>> = {
  upsOutputVoltage: "電圧",
  upsOutputPower: "電力",
};

export const OID_VARIANTS: readonly OidVariant[] = [
  { id: "3-8-a", line: 3, column: "upsOutputVoltage" },
  { id: "3-8-b", line: 2, column: "upsOutputVoltage" },
  { id: "3-8-h", holdout: true, line: 1, column: "upsOutputPower" },
];

export const LINES = Object.keys(upsObject("upsOutputVoltage").values).map(Number);

/** The suffix counted from 0 (the near miss): one less, or one more on the first line. */
const offByOne = (line: number) => (line > 1 ? line - 1 : line + 1);

export function oidVars(v: OidVariant): Record<string, string> {
  const right = instanceSuffix("column", v.line);
  const scalar = instanceSuffix("scalar");
  return {
    n: String(v.line),
    what: COLUMN_JA[v.column],
    right,
    w1: scalar,
    w2: `.${offByOne(v.line)}`,
    answer: `${right} です。出力の表は、出力の相1つが1行です。${COLUMN_JA[v.column]}の列の番号の末尾に、行の番号（相の番号 ${v.line}）を足して、どの行の値かを指します。${scalar} は、1台に1つしか値のないものに付ける印です。行の番号は 1 から始まるので、${v.line}相目は .${v.line - 1} ではありません。次の画面で、UPS-1 の木をたどって Get してみましょう。`,
  };
}

// ---------------------------------------------------------------- 触る

export interface TreeItem {
  key: string;
  oid: readonly number[];
  /** What it is, in words. */
  label: string;
  kind: "branch" | "scalar" | "column";
  /** The unit of its values, from RFC 1628. */
  unit?: string;
  depth: number;
}

const obj = (name: string, label: string, depth: number, unit?: string): TreeItem => {
  const o = upsObject(name);
  return { key: name, oid: o.oid, label, kind: o.kind, ...(unit ? { unit } : {}), depth };
};

/** RFC 1628: upsOutputTable is upsOutput 4, its row upsOutputEntry is 4.1 (no values of their own). */
const OUTPUT_TABLE = [...UPS_OUTPUT_BRANCH, 4];
const OUTPUT_ENTRY = [...OUTPUT_TABLE, 1];

export const TREE: readonly TreeItem[] = [
  { key: "upsBattery", oid: UPS_BATTERY_BRANCH, label: "電池の値をまとめる枝", kind: "branch", depth: 0 },
  obj("upsBatteryStatus", "電池の状態（2 は正常）", 1),
  obj("upsBatteryTemperature", "電池温度", 1, "℃"),
  { key: "upsOutput", oid: UPS_OUTPUT_BRANCH, label: "出力の値をまとめる枝", kind: "branch", depth: 0 },
  obj("upsOutputSource", "出力の電源（3 は通常）", 1),
  { key: "upsOutputTable", oid: OUTPUT_TABLE, label: "出力の表", kind: "branch", depth: 1 },
  { key: "upsOutputEntry", oid: OUTPUT_ENTRY, label: "表の1行の形", kind: "branch", depth: 2 },
  obj("upsOutputVoltage", "出力の電圧（相ごとの表の列）", 3, "V"),
  obj("upsOutputPower", "出力の電力（相ごとの表の列）", 3, "W"),
];

export const SUFFIXES = ["", "0", "1", "2", "3"] as const;
export type Suffix = (typeof SUFFIXES)[number];
export const suffixLabel = (x: Suffix) => (x === "" ? "なし" : `.${x}`);

export const itemOf = (key: string): TreeItem => {
  const t = TREE.find((x) => x.key === key);
  if (!t) throw new RangeError(`oidtree: no item ${key}`);
  return t;
};

export const requested = (key: string, suffix: Suffix): number[] => [
  ...itemOf(key).oid,
  ...(suffix === "" ? [] : [Number(suffix)]),
];

export const outcomeOf = (key: string, suffix: Suffix): GetOutcome =>
  snmpGet(UPS1_AGENT, requested(key, suffix));

export function outcomeText(key: string, suffix: Suffix): string {
  const r = outcomeOf(key, suffix);
  if (r.kind !== "value") return `値の代わりに ${r.kind}`;
  const unit = itemOf(key).unit;
  return `値 ${r.value}${unit ? ` ${unit}` : ""}`;
}

export const START: { pick: string; suffix: Suffix } = { pick: "upsBatteryStatus", suffix: "" };

export const TASKS = ["scalar", "row", "row0", "branch"] as const;
export type Task = (typeof TASKS)[number];
export const TASK_GOAL: Readonly<Record<Task, { pick: string; suffix: Suffix }>> = {
  scalar: { pick: "upsBatteryTemperature", suffix: "0" },
  row: { pick: "upsOutputVoltage", suffix: "2" },
  row0: { pick: "upsOutputVoltage", suffix: "0" },
  branch: { pick: "upsBattery", suffix: "" },
};

export interface OidSim {
  pick: string;
  suffix: Suffix;
  /** The last Get sent, or null before the first. */
  last: { pick: string; suffix: Suffix } | null;
  done: Task[];
}

/** The scene from `pick`, `suffix` and `get` actions (read defensively). */
export function oidSim(actions: readonly Record<string, unknown>[]): OidSim {
  let { pick, suffix } = START;
  let last: OidSim["last"] = null;
  const done: Task[] = [];
  for (const a of actions) {
    if (a.action === "pick" && typeof a.key === "string" && TREE.some((t) => t.key === a.key)) pick = a.key;
    else if (a.action === "suffix" && SUFFIXES.includes(a.suffix as Suffix)) suffix = a.suffix as Suffix;
    else if (a.action === "get") {
      last = { pick, suffix };
      for (const k of TASKS) {
        const g = TASK_GOAL[k];
        if (!done.includes(k) && g.pick === pick && g.suffix === suffix) done.push(k);
      }
    }
  }
  return { pick, suffix, last, done };
}

export function taskText(k: Task): { title: string; done: string } {
  const g = TASK_GOAL[k];
  const it = itemOf(g.pick);
  const oid = oidText(requested(g.pick, g.suffix));
  const got = outcomeText(g.pick, g.suffix);
  const title =
    g.suffix === ""
      ? `${it.label.replace(/（.*）$/, "")}（${it.key}）を、そのまま Get する`
      : `${it.label.replace(/（.*）$/, "")}（${it.key}）に ${suffixLabel(g.suffix)} を付けて Get する`;
  if (k === "scalar") return { title, done: `${got} が返りました。電池温度の値は ${oid} にあります。` };
  if (k === "row") return { title, done: `${got} が返りました。出力の表の2行目（出力の2相目）の電圧です。` };
  if (k === "row0")
    return { title, done: `${got} が返りました。出力の電圧の列はありますが、行の番号 0 の行はありません。` };
  return {
    title,
    done: `${got} が返りました。${it.key} は値をまとめる枝で、それ自体は値を持ちません。`,
  };
}

export const OID_DONE =
  "4つをためしました。noSuchObject も noSuchInstance も、エラーとしてではなく、Get の応答の値の欄に、値の代わりとして入って返りました。応答が来ても、値が読めたとは限りません。";

/** 「ことば」 of 触る: [word, what it is]. */
export const OID_WORDS: readonly [string, string][] = [
  ["OID", "数字を点でつないだ番号です。木の根から枝をたどった道すじを、左から順に表します。"],
  [
    "表の列",
    "表の縦の1列です。行（出力の相1つ）ごとに1つずつ値があります。UPS-1 の出力の表は3行で、行の番号は 1〜3 です。",
  ],
  ["Get", "OID を1つ指定して、その値を読む要求です。"],
];

export const PREMISE = `電気室の UPS-1（${UPS_IP}、SNMP v2c）です。木は、RFC 1628 が UPS の値に決めた番号の一部です（頭はどれも 1.3.6.1.2.1.33.1）。`;

// ---------------------------------------------------------------- 確認

export const UPTIME_OID = oidText(upsObject("sysUpTime").oid);
export const NUM_LINES_OID = `${oidText(upsObject("upsOutputNumLines").oid)}${instanceSuffix("scalar")}`;

// ---------------------------------------------------------------- sheet

export const OUTPUT_VOLTAGE = upsObject("upsOutputVoltage");
export const OUTPUT_POWER = upsObject("upsOutputPower");
export const NUM_LINES = upsObject("upsOutputNumLines");

/** The 確認's figure: the values of the question, as [name, number]. */
export const CHECK_VALUES: readonly [string, string][] = [
  ["sysUpTime", UPTIME_OID],
  ["upsBatteryTemperature", oidText(upsObject("upsBatteryTemperature").oid)],
  ["upsOutputNumLines", oidText(NUM_LINES.oid)],
  ["upsOutputVoltage", oidText(OUTPUT_VOLTAGE.oid)],
  ["upsOutputPower", oidText(OUTPUT_POWER.oid)],
];

export function oidSheetStage(v: OidVariant, step: "predict" | "check"): string {
  if (step === "predict")
    return [
      "画面の図（問いの上に出ます）:",
      "",
      `- UPS-1（${UPS_IP}）の出力の表（RFC 1628）: 出力の相1つが1行。行の番号（upsOutputLineIndex）は ${LINES.join("・")}`,
      `- 出力の${COLUMN_JA[v.column]}の列（${v.column}）の番号: ${oidText(upsObject(v.column).oid)}`,
    ].join("\n");
  return [
    "画面の図（確認の上に出ます）:",
    "",
    `- UPS-1（${UPS_IP}、SNMP v2c）の値: ${CHECK_VALUES.map(([k, o]) => `${k} ${o}`).join(" ／ ")}`,
  ].join("\n");
}

export function oidSheetTouch(): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...OID_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `場面: ${PREMISE}`,
    "",
    `画面の上: UPS-1 の木（${TREE.map((t) => `${t.key} ${oidText(t.oid)} ${t.label}`).join("・")}）。項目を押して選び、番号の後ろに付けるもの（${SUFFIXES.map(suffixLabel).join("・")}）を選んで「Get する」を押すと、送った OID と、UPS-1 の答えが出ます。最初は ${START.pick}・「${suffixLabel(START.suffix)}」で、まだ送っていません。最初の状態は、どのためすことにも当たりません。`,
    "",
    "ためすこと（順はどれからでもかまいません）:",
    "",
    ...TASKS.map((k, i) => `${i + 1}. ${taskText(k).title}`),
    "",
    "ためしたあとに出る文（そのことをためすまでは出ません。上から順に解き、先に読まないでください）:",
    "",
    ...TASKS.map((k, i) => `- ${i + 1} のあと: 「${taskText(k).done}」`),
    `- 4つを終えると: 「${OID_DONE}」`,
  ].join("\n");
}
