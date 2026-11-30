import { applyScale, fitsRegister, float32Registers, rawForScale, registerRange } from "../../../engine";

/**
 * Unit 1-4 「レジスタと小数」. Only inputs are written here: the value the
 * 予想 asks about and where the register starts in 触る. Every number shown (the whole
 * number to put in, the scaled reading, the float32 registers, the range) comes from
 * src/engine/scale.ts.
 */

/** The three ways of reading the register that the learner switches between. */
export const FORMS = ["x1", "x01", "float"] as const;
export type Form = (typeof FORMS)[number];

export const FORM_LABEL: Record<Form, string> = {
  x1: "×1",
  x01: "×0.1",
  float: "float32（2つ）",
};

/** The scale of each whole-number form. */
export const FORM_SCALE: Record<Exclude<Form, "float">, number> = { x1: 1, x01: 0.1 };

export interface RegisterVariantInput {
  id: string;
  holdout?: boolean;
  /** What the value is (温度・湿度). */
  what: string;
  value: number;
  unit: string;
  /** How far below the target whole number the register starts in 触る. */
  below: number;
}

export const REGISTER_VARIANT_INPUTS: readonly RegisterVariantInput[] = [
  { id: "1-4-a", what: "温度", value: 23.5, unit: "℃", below: 5 },
  { id: "1-4-b", what: "湿度", value: 45.6, unit: "%", below: 6 },
  { id: "1-4-h", what: "温度", value: 18.2, unit: "℃", below: 4, holdout: true },
];

export interface RegisterVariant extends RegisterVariantInput {
  /** The whole number to put in for the value at ×0.1. */
  raw: number;
  /** Where the register starts in 触る. */
  start: number;
  /** The value as a float32 in two registers, upper word first. */
  words: readonly [number, number];
}

export const REGISTER_VARIANTS: readonly RegisterVariant[] = REGISTER_VARIANT_INPUTS.map((v) => {
  const raw = rawForScale(v.value, FORM_SCALE.x01);
  return { ...v, raw, start: raw - v.below, words: float32Registers(v.value) };
});

export const REGISTER_MAX = registerRange().max;
export const REGISTER_MAX_SCALED = applyScale(REGISTER_MAX, FORM_SCALE.x01);

export const registerVars = (v: RegisterVariant): Record<string, string> => ({
  what: v.what,
  value: String(v.value),
  unit: v.unit,
  raw: String(v.raw),
  max: String(REGISTER_MAX),
  max_scaled: String(REGISTER_MAX_SCALED),
});

/** The things to try in 触る, in order. */
export const TASKS = ["make", "x1", "float"] as const;
export type Task = (typeof TASKS)[number];

export interface RegisterProgress {
  raw: number;
  form: Form;
  /** How many tasks were done, in order. */
  reached: number;
  done: boolean;
  /** The last ＋ hit the top of the register (or − the bottom). */
  atEdge: "max" | "min" | null;
}

const isForm = (x: unknown): x is Form => typeof x === "string" && (FORMS as readonly string[]).includes(x);

/** The register, the form and the tasks done, from the `register` actions (read defensively). */
export function registerProgress(
  actions: readonly Record<string, unknown>[],
  v: Pick<RegisterVariant, "raw" | "start">,
): RegisterProgress {
  let raw = v.start;
  let form: Form = "x01";
  let reached = 0;
  let atEdge: RegisterProgress["atEdge"] = null;
  for (const a of actions) {
    if (a.action !== "register") continue;
    if (typeof a.raw === "number" && fitsRegister(a.raw)) raw = a.raw;
    if (isForm(a.form)) form = a.form;
    atEdge = a.edge === "max" || a.edge === "min" ? a.edge : null;
    const task = TASKS[reached];
    if (task === "make" && form === "x01" && raw === v.raw) reached += 1;
    else if (task === "x1" && form === "x1" && raw === v.raw) reached += 1;
    else if (task === "float" && form === "float") reached += 1;
  }
  return { raw, form, reached, done: reached >= TASKS.length, atEdge };
}

/** What the display reads for a whole-number form. */
export const readAs = (raw: number, form: Exclude<Form, "float">): number =>
  applyScale(raw, FORM_SCALE[form]);

/** The reading as the display shows it: ×0.1 always with one decimal place (23.0, not 23). */
export const readText = (raw: number, form: Exclude<Form, "float">): string =>
  form === "x01" ? readAs(raw, form).toFixed(1) : String(readAs(raw, form));

/** 「ことば」 of 触る: [word, what it is]. Shown on screen and in the question sheet. */
export const REGISTER_WORDS: readonly [string, string][] = [
  [
    "レジスタ",
    `Modbus の機器が値を入れておく、16ビットの入れ物です。整数として読むと 0〜${REGISTER_MAX} です。`,
  ],
  ["倍率", `整数を読むときに掛ける数です。×0.1 なら、表せる範囲は 0〜${REGISTER_MAX_SCALED} になります。`],
];

/** A task of 触る: its title, and the sentence shown once it is done. */
export function taskText(t: Task, v: RegisterVariant): { title: string; done: string } {
  if (t === "make")
    return {
      title: `倍率 ×0.1 で、読む値を ${v.value}${v.unit} にする`,
      done: `レジスタには整数の ${v.raw} が入っています。${v.value} は入っていません。`,
    };
  if (t === "x1")
    return {
      title: "そのまま、倍率を ×1 に切り替える",
      done: `同じ ${v.raw} でも、×1 なら ${readText(v.raw, "x1")}${v.unit} と読めてしまいます。倍率は、レジスタの中ではなく、機器のレジスタ表に書かれています。`,
    };
  return {
    title: "float32 に切り替える",
    done: `小数を 32ビットで表すので、レジスタを2つ使います。1つ目の ${v.words[0]} だけでは ${v.value} になりません。中のビットの決まりは 4-5 で学びます。`,
  };
}

/** What 触る says at the ends of the register. */
export const EDGE_TEXT = {
  max: `これ以上は入りません。レジスタ1つの最大は ${REGISTER_MAX} です。`,
  min: "0 より小さい数は、この読み方では入りません。マイナスの値を入れる読み方（符号付き）もあり、4-6 で学びます。",
} as const;

/**
 * The 触る screen as text for `npm run sheet`: what the learner reads on it before the 確認
 * (ことば, the tasks and the sentence each shows once done, the messages at the ends).
 */
export function registerSheetTouch(v: RegisterVariant): string {
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...REGISTER_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `制御盤: レジスタの箱（整数）、「読む値」の表示、−／＋（1ずつ）、読み方のボタン（${FORMS.map((f) => FORM_LABEL[f]).join("・")}）。最初はレジスタが ${v.start}、読み方は ×0.1 で、読む値は ${readText(v.start, "x01")}${v.unit} と出ます。float32 を選ぶと箱が2つ（1つ目 ${v.words[0]}・2つ目 ${v.words[1]}）になり、−／＋ は「float32 では使いません」になります。`,
    "",
    "ためすこと（この順に数えます。できると下の文が出ます）:",
    "",
    ...TASKS.map((t, i) => {
      const x = taskText(t, v);
      return `${i + 1}. ${x.title} → 「${x.done}」`;
    }),
    "",
    `端で押したとき: 「${EDGE_TEXT.max}」「${EDGE_TEXT.min}」`,
  ].join("\n");
}
