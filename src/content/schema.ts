import { z } from "zod";

/**
 * One unit = one Markdown file in content/units/. Frontmatter is validated here;
 * the body must contain exactly the four sections below, in order.
 */
export const SECTION_TITLES = ["問い", "触る", "確認", "用語"] as const;
export type SectionTitle = (typeof SECTION_TITLES)[number];

export const THEMES = [
  { no: 1, name: "全体像", desc: "データの表し方と全体像" },
  { no: 2, name: "読み方", desc: "ポーリング・COV・Trap" },
  { no: 3, name: "発見", desc: "番地・NodeId・OID" },
  { no: 4, name: "型と単位", desc: "数値の型・スケール・単位" },
  { no: 5, name: "品質と時刻", desc: "値の信頼度とタイムスタンプ" },
  { no: 6, name: "送信", desc: "HTTPS・MQTT・outbox" },
  { no: 7, name: "活用", desc: "時系列DB" },
  { no: 8, name: "安全", desc: "総点検" },
] as const;

/**
 * 「全体の地図」 on the home: what each theme is about, in one plain sentence
 * (no terms the learner has not met yet). Keyed by THEMES[].no.
 */
export const THEME_ABOUT: Readonly<Record<number, string>> = {
  1: "現場の温度1つがクラウドに届くまでの道すじと、機器の中で数字がどう入っているかを知ります。",
  2: "ゲートウェイが機器から値を受け取る方法（決まった間隔で読む・変わったら知らせてもらう）を比べます。",
  3: "機器の中にたくさんある値から、読みたい1点をどう指し示すかを学びます。",
  4: "読んだ数字を、正しい形・倍率・単位の値に直します。",
  5: "その値が信用できるか、いつの値かを確かめます。",
  6: "値をインターネット越しにクラウドへ送り、途中で失わないしくみを学びます。",
  7: "クラウドにためた時刻つきの値を、グラフや分析に使います。",
  8: "現場の設備を止めない・書き換えないための点検を、まとめて行います。",
};

export const claimSchema = z.object({
  kind: z.enum(["spec", "field"]),
  /** URL plus section number, e.g. "Modbus Application Protocol V1.1b3 §4.2 https://..." */
  source: z.string().min(1),
  /** Short quote or paraphrase that the claim rests on. */
  excerpt: z.string().min(1),
});

/** How a check question names the thing that may be wrong ("誤っている説明はどれでしょう？"). */
export const claimNounSchema = z.enum(["説明", "手順", "対応", "設定", "指示", "設計"]);

/*
 * Optional fields checked by `npm run check:content` (src/content/checks.ts). Example:
 *
 *   knobs: [order]
 *   variants: [{ id: a }, { id: b }, { id: c, holdout: true }]
 *   computed: [{ calc: wordorder, input: { registers: [16828, 0], order: ABCD }, shown: 23.5 }]
 *
 * Write nested lists in YAML flow style ([...], {...}) as above: biome's Markdown
 * formatter re-indents block-style nested lists in frontmatter and breaks them.
 */

/** One number stated in a unit, recomputed by the content check: `{calc, input, shown}`. */
export const computedSchema = z.object({
  /** Key in CALCS (src/engine/calcs.ts), e.g. "wordorder". */
  calc: z.string().min(1),
  /** Input object passed to the calc as-is. */
  input: z.record(z.string(), z.unknown()),
  /** The value the unit shows the learner. */
  shown: z.union([z.number(), z.string()]),
  /** Allowed relative error for floats (default 1e-9). */
  tolerance: z.number().min(0).optional(),
});

/** A knob: its name, or an object with at least an `id` (views may add more keys). */
export const knobSchema = z.union([z.string().min(1), z.looseObject({ id: z.string().min(1) })]);

/**
 * A question version. `holdout: true` marks the one held back from practice.
 * `protocol` overrides the unit's protocol for this version (spaced review uses a
 * version in another protocol as the 「別プロトコル」 question of the same axis).
 */
export const variantSchema = z.looseObject({
  id: z.string().min(1),
  holdout: z.boolean().optional(),
  protocol: z.string().min(1).optional(),
});

/**
 * Concept fields (つまずきから戻る仕組み, curriculum 0-3 段階0). Ids are those of
 * content/concepts.json; `npm run check:content` checks them against each other and
 * against the course order. Write them in YAML flow style, e.g.
 *
 *   level: basic
 *   teaches: [NUM-REG]
 *   introduces: [NUM-SCALE, NUM-FLOAT]
 *   requires: [NUM-BIT, NUM-BYTE, NUM-HEX]
 *   probes: [{ step: predict, concepts: [NUM-REG] }, { step: check, concepts: [NUM-FLOAT] }]
 *   choice_concepts: [{ step: check, choice: 2, concepts: [NUM-FLOAT] }]
 *
 * `choice` counts the step's list items ("- …") from 0, in file order, including
 * 「誤りはない」「この情報では決められない」.
 */
export const LEVELS = ["intro", "basic", "practice", "deep"] as const;
export type Level = (typeof LEVELS)[number];

/** The steps a question can be asked in. */
export const PROBE_STEPS = ["predict", "check"] as const;
export type ProbeStep = (typeof PROBE_STEPS)[number];

const conceptId = z.string().regex(/^[A-Z]+-[A-Z0-9]+$/, "概念IDは NUM-REG の形にしてください");

export const probeSchema = z.object({
  step: z.enum(PROBE_STEPS),
  concepts: z.array(conceptId).min(1),
});

export const choiceConceptSchema = z.object({
  step: z.enum(PROBE_STEPS),
  choice: z.number().int().min(0),
  concepts: z.array(conceptId).min(1),
});

export const unitFrontmatterSchema = z.object({
  /** Stable, human-facing number: "u0", "1-1", "2-3". Also used in the URL. */
  id: z.string().regex(/^(u0|[1-8]-[1-9]|sample)$/),
  theme: z.number().int().min(0).max(8),
  title: z.string().min(1).max(40),
  minutes: z.number().min(1).max(6),
  required: z.boolean(),
  /** Glossary term this unit adds, e.g. "T4-WORDORDER-01". */
  term_id: z.string().min(1),
  /** Which registered sim view renders this unit (see src/ui/unit/registry.ts). */
  sim: z.string().min(1),
  /** Scaffolding level: U1 worked example ... U5 procedure/instruction. */
  form: z.enum(["U1", "U2", "U3", "U4", "U5"]),
  /**
   * Question ids reused by spaced review (src/core/progress/review.ts). The unit's sim
   * may render an id as its own question (registerReviewQuestion); any other id is
   * asked as the 確認 question again.
   */
  review_q: z.array(z.string().min(1)).min(1),
  /**
   * Concept axis for spaced review, e.g. "wordorder" or "missed-change". Units that
   * share an axis but differ in `protocol` are mixed into each other's later reviews,
   * and a correct answer in another protocol earns ● (習熟). Defaults to the unit id.
   */
  axis: z.string().min(1).optional(),
  /** The protocol the unit's questions are about, e.g. "modbus", "bacnet", "snmp", "opcua". */
  protocol: z.string().min(1).optional(),
  claim_noun: claimNounSchema,
  /** 「この5分で学ぶこと」: one sentence. */
  goal: z.string().min(1).max(80),
  /** 「到達の目安」: one sentence, a concrete thing the learner can now do. */
  can_do: z.string().min(1).max(80),
  claims: z.array(claimSchema).min(1),
  /** Ids of units this one replaces after a split/merge. */
  supersedes: z.array(z.string()).optional(),
  content_ver: z.number().int().min(1).default(1),
  /** Hidden units are reachable by URL only (used for the layout sample). */
  hidden: z.boolean().default(false),
  /**
   * Numbers the unit states, declared so `npm run check:content` can recompute
   * them with src/engine (CALCS in src/engine/calcs.ts). Optional.
   */
  computed: z.array(computedSchema).optional(),
  /**
   * The knobs (controls) the sim offers. Optional; a unit should have one knob,
   * and the content check warns when it declares more.
   */
  knobs: z.array(knobSchema).optional(),
  /**
   * Versions of the question for repeat practice. Optional; the content check
   * warns unless there are at least 2 and exactly one has `holdout: true`
   * (kept back to see whether learning transfers to an unseen version).
   */
  variants: z.array(variantSchema).optional(),
  /** intro（入門）| basic（基礎）| practice（実務）| deep（深掘り）. */
  level: z.enum(LEVELS).optional(),
  /** Concepts this unit mainly teaches (the first place to go back to). */
  teaches: z.array(conceptId).optional(),
  /** Concepts this unit only names, with one line. */
  introduces: z.array(conceptId).optional(),
  /** Concepts taught earlier that this unit deepens. */
  deepens: z.array(conceptId).optional(),
  /** Concepts this unit takes as known: shown as 「使う言葉」 at its entrance. */
  requires: z.array(conceptId).optional(),
  /** Which concepts each step's question probes. */
  probes: z.array(probeSchema).optional(),
  /** The concept a wrong choice points at (index into the step's list items, from 0). */
  choice_concepts: z.array(choiceConceptSchema).optional(),
  /** 「教える人へ」: what to show on site, common questions, what to say to a wrong answer. */
  mentor_note: z.string().min(1).max(200).optional(),
});

export type UnitFrontmatter = z.infer<typeof unitFrontmatterSchema>;

/**
 * A 「前提」 page: what the learner reads before the 問い (a premise the question needs,
 * a table to look at). Optional; a unit may have several, shown in order on step 1.
 */
export interface IntroPage {
  /** The text after 「## 前提」 (may be ""). */
  title: string;
  /** The page body: paragraphs, 「- 」 lists, 「| 」 tables, ==marks==. */
  body: string;
}

export interface Unit extends UnitFrontmatter {
  sections: Record<SectionTitle, string>;
  /** 「前提」 pages before the 問い, in order. Absent when the unit has none. */
  intro?: IntroPage[];
  /** Source path, for error messages. */
  path: string;
}
