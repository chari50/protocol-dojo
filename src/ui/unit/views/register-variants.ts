import { applyScale, fitsRegister, float32Registers, rawForScale, registerRange } from "../../../engine";

/**
 * Unit 1-4 「レジスタに入る値・入らない値」. Only inputs are written here: the value the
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
