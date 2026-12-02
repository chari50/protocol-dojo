import { applyScale, fitsRegister, rawForScale, registerRange } from "../../../engine";

/**
 * Unit 1-4 「レジスタと倍率」. Only inputs are written here: the value the 予想 asks about
 * and where the register starts in 触る. Every number shown (the whole number to put in,
 * the scaled reading, the range) comes from src/engine/scale.ts. float32 is only named in
 * this unit (4-5 teaches it), so 触る does not use it (2026-12-02 kengo).
 */

/**
 * The scales the gateway can be set to. The datasheet gives one of them for the point; the
 * device never sends it (2026-12-02 kengo: 「倍率はビットで表現しない？」 — it does not).
 */
export const FORMS = ["x1", "x01", "x001"] as const;
export type Form = (typeof FORMS)[number];

export const FORM_LABEL: Record<Form, string> = {
  x1: "×1",
  x01: "×0.1",
  x001: "×0.01",
};

/** The scale of each form. */
export const FORM_SCALE: Record<Form, number> = { x1: 1, x01: 0.1, x001: 0.01 };

export interface RegisterVariantInput {
  id: string;
  holdout?: boolean;
  /** The point's name as the datasheet writes it (還気温度). */
  point: string;
  value: number;
  unit: string;
  /** How far below the target whole number the register starts in 触る. */
  below: number;
}

export const REGISTER_VARIANT_INPUTS: readonly RegisterVariantInput[] = [
  { id: "1-4-a", point: "還気温度", value: 23.5, unit: "℃", below: 5 },
  { id: "1-4-b", point: "室内の湿度", value: 45.6, unit: "%", below: 6 },
  { id: "1-4-h", point: "外気温度", value: 18.2, unit: "℃", below: 4, holdout: true },
];

export interface RegisterVariant extends RegisterVariantInput {
  /** The whole number to put in for the value at ×0.1. */
  raw: number;
  /** Where the register starts in 触る. */
  start: number;
}

export const REGISTER_VARIANTS: readonly RegisterVariant[] = REGISTER_VARIANT_INPUTS.map((v) => {
  const raw = rawForScale(v.value, FORM_SCALE.x01);
  return { ...v, raw, start: raw - v.below };
});

export const REGISTER_MAX = registerRange().max;

export const registerVars = (v: RegisterVariant): Record<string, string> => ({
  point: v.point,
  value: String(v.value),
  unit: v.unit,
  raw: String(v.raw),
  max: String(REGISTER_MAX),
});

/** The things to try in 触る, in order: make the value, set the wrong scale, set it back. */
export const TASKS = ["make", "x1", "back"] as const;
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

/** The register, the gateway's scale and the tasks done, from the `register` actions (read defensively). */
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
    else if (task === "back" && form === "x01" && raw === v.raw) reached += 1;
  }
  return { raw, form, reached, done: reached >= TASKS.length, atEdge };
}

/** What the gateway reads at a scale. */
export const readAs = (raw: number, form: Form): number => applyScale(raw, FORM_SCALE[form]);

/** The reading as shown: as many decimal places as the scale has (23.0, not 23; 2.35). */
export const readText = (raw: number, form: Form): string => {
  const places = form === "x1" ? 0 : form === "x01" ? 1 : 2;
  return readAs(raw, form).toFixed(places);
};

/** The formula the gateway screen shows: 「235 × 0.1 = 23.5」. */
export const formulaText = (raw: number, form: Form): string =>
  `${raw} × ${FORM_SCALE[form]} = ${readText(raw, form)}`;

/** The datasheet's row for the point (what 触る and the sheet show). */
export const datasheetRow = (v: Pick<RegisterVariant, "point" | "unit">) => ({
  point: v.point,
  type: "uint16（整数）",
  scale: FORM_LABEL.x01,
  unit: v.unit,
});

/** 用語 of 触る: [term, what it is]. Shown on screen and in the question sheet. */
export const REGISTER_WORDS: readonly [string, string][] = [
  ["レジスタ", `Modbus の機器が値を入れておく、16ビットの入れ物です。0〜${REGISTER_MAX} の整数が入ります。`],
  ["uint16", `資料に書かれる型の名前で、「0〜${REGISTER_MAX} の整数」という意味です。`],
  [
    "倍率",
    "ゲートウェイが、読んだ整数に掛ける数です。×1・×0.1・×0.01 など機器ごとに違い、資料の表に書いてあります。",
  ],
];

/** A task of 触る: its title, and the sentence shown once it is done. */
export function taskText(t: Task, v: RegisterVariant): { title: string; done: string } {
  if (t === "make")
    return {
      title: `−／＋ でレジスタの整数を変えて、ゲートウェイが読む値を ${v.value}${v.unit} にする`,
      done: `レジスタに入っているのは整数の ${v.raw} です。${v.value} という小数は入っていません。`,
    };
  if (t === "x1")
    return {
      title: "ゲートウェイの倍率を ×1 に変える",
      done: `同じ ${v.raw} でも、×1 なら ${readText(v.raw, "x1")}${v.unit} と読んでしまいます。機器から届くのは整数だけで、倍率は届きません。`,
    };
  return {
    title: "資料の表どおりの倍率に戻す",
    done: `資料の表の倍率 ${FORM_LABEL.x01} をゲートウェイに設定すると、${v.value}${v.unit} と正しく読めます。`,
  };
}

/** What 触る says at the ends of the register. */
export const EDGE_TEXT = {
  max: `これ以上は入りません。レジスタ1つの最大は ${REGISTER_MAX} です。`,
  min: "0 より小さい数は、uint16 では入りません。マイナスの値を入れる型（符号付き）もあり、4-6 で学びます。",
} as const;

/**
 * The 触る screen as text for `npm run sheet`: what the learner reads on it before the 確認
 * (用語, the three parts of the picture, the tasks and the sentence each shows once done).
 */
export function registerSheetTouch(v: RegisterVariant): string {
  const row = datasheetRow(v);
  return [
    "画面の文（触るで学習者が読むもの）:",
    "",
    ...REGISTER_WORDS.map(([dt, dd]) => `- ${dt}: ${dd}`),
    "",
    `絵（上から順に）: ①機器（空調機）のレジスタ（整数、−／＋ で1ずつ変わる。最初は ${v.start}）。「機器が送るのは、この整数だけです」。②機器の資料の表の1行「${row.point}｜${row.type}｜倍率 ${row.scale}｜${row.unit}」。③ゲートウェイの倍率の設定（${FORMS.map((f) => FORM_LABEL[f]).join("・")}、最初は ×0.1）と計算式「${formulaText(v.start, "x01")}${v.unit}」、クラウドへ送る値。`,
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
