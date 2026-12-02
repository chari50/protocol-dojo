import type { SectionTitle } from "../../../../content";

/**
 * Reads the four sections of a drill unit (1-7, 1-8, 1-9) into the parts the shared
 * steps show. Same body syntax as 4-4 (see the comment at the top of content/units/4-4.md):
 *   - "- item" lists, "- [x] item" marks the right one (in 確認: the wrong claim)
 *   - "> 見出し: 本文" fixed fields
 *   - {name} placeholders are filled per variant; ==word== highlights.
 * The 用語 list holds exactly 3 words for TermPicker; [x] marks the glossary word.
 * 用語 starts with a question that does not contain the word, and names it in a
 * 「> 名前:」 field that the step shows only after the word is picked.
 */
export interface Choice {
  text: string;
  correct: boolean;
}

export interface Block {
  paras: string[];
  list: Choice[];
  fields: Record<string, string>;
}

export function parseBlock(src: string): Block {
  const block: Block = { paras: [], list: [], fields: {} };
  for (const chunk of src.split(/\r?\n\s*\r?\n/)) {
    const text = chunk.trim();
    if (!text || text.startsWith("<!--")) continue;
    const lines = text.split(/\r?\n/).map((l) => l.trim());
    if (lines.every((l) => l.startsWith("- "))) {
      for (const l of lines) {
        const m = /^- (\[x\] )?(.+)$/.exec(l);
        if (m?.[2]) block.list.push({ text: m[2].trim(), correct: Boolean(m[1]) });
      }
    } else if (lines.every((l) => l.startsWith(">"))) {
      const body = lines.map((l) => l.replace(/^>\s?/, "")).join("");
      const m = /^([^:：]+)[:：]\s*(.+)$/.exec(body);
      if (m?.[1] && m[2]) block.fields[m[1].trim()] = m[2].trim();
    } else {
      block.paras.push(lines.join(""));
    }
  }
  return block;
}

export interface TermContent {
  /** First line of 用語: a question asking for the word, e.g. 「…を、何と呼ぶでしょう？」. */
  question: string;
  /** 「> 名前:」: the sentence that names the word. Shown only after the pick. */
  name: string;
  choices: [string, string, string];
  word: string;
  canDo: string;
  tomorrow: string;
}

export interface DrillContent {
  predict: { question: string; options: Choice[]; answer: string };
  touch: { instruction: string };
  check: CheckContent;
  term: TermContent;
  /**
   * A unit that adds no word (8-7, a capstone: the curriculum gives it no 用語) looks back on
   * words of earlier units instead. Then `term` has the question, できること and 明日の問い only
   * (no choices, word or 名前), and the 用語 step shows these cards in place of the picker.
   */
  review?: ReviewItem[];
}

/** One card of a look-back 用語 step: the 観点 and the earlier unit whose word it looks back on. */
export interface ReviewItem {
  label: string;
  unitId: string;
}

const REVIEW_FIELD = /^>\s?見直す語[:：]/m;

/**
 * The 用語 section of a unit that adds no word: a question, 「> 見直す語: 観点（単元の番号）・…」,
 * できること and 明日の問い. No word chips, so no 名前 and nothing for TermPicker.
 */
export function parseReviewSection(src: string): { term: TermContent; review: ReviewItem[] } {
  const y = parseBlock(src);
  if (y.list.length) throw new Error("「用語」で語を見直す単元には、語の選択肢を書きません");
  const review = [...need(y.fields.見直す語, "見直す語").matchAll(/([^・（]+)（([1-8]-[1-9])）/g)].map(
    (m) => ({
      label: (m[1] ?? "").trim(),
      unitId: m[2] ?? "",
    }),
  );
  if (review.length < 2)
    throw new Error("「見直す語」は「観点（単元の番号）」を「・」でつないで2つ以上書いてください");
  return {
    term: {
      question: need(y.paras[0], "用語の問い"),
      name: "",
      choices: ["", "", ""],
      word: "",
      canDo: need(y.fields.できること, "できること"),
      tomorrow: need(y.fields.明日の問い, "明日の問い"),
    },
    review,
  };
}

/**
 * Whole-answer options of 確認: list items with one of these exact labels are shown as
 * buttons below the AI answer instead of as statements of it. [x] on one of them makes
 * it the answer (nothing in the AI answer is wrong, or it cannot be decided).
 */
export const WHOLE_ANSWERS = {
  誤りはない: "none",
  この情報では決められない: "undecidable",
  足りないものがある: "missing",
} as const;

export type WholeLabel = keyof typeof WHOLE_ANSWERS;

export const isWholeLabel = (text: string): text is WholeLabel => Object.hasOwn(WHOLE_ANSWERS, text);

export interface WholeChoice extends Choice {
  text: WholeLabel;
  id: (typeof WHOLE_ANSWERS)[WholeLabel];
}

/** Statements and whole answers, split from the 確認 list (order kept within each). */
export function splitWhole(list: readonly Choice[]): { statements: Choice[]; whole: WholeChoice[] } {
  const statements: Choice[] = [];
  const whole: WholeChoice[] = [];
  for (const c of list) {
    if (isWholeLabel(c.text)) whole.push({ ...c, text: c.text, id: WHOLE_ANSWERS[c.text] });
    else statements.push(c);
  }
  return { statements, whole };
}

export interface CheckContent {
  question: string;
  asked: string;
  /** The AI answer's statements; [x] (correct) marks the wrong one. */
  statements: Choice[];
  /** Whole-answer options below the AI answer; [x] when the answer is one of them. */
  whole: WholeChoice[];
  fix: string;
  explain: string;
  /**
   * 「> 決められないとき:」 (optional): the reply to 「この情報では決められない」 when that is
   * not the answer, naming what in the question decides it. Without it a generic reply is used.
   */
  undecidable?: string;
}

/**
 * The 確認 section: a question, 「> 質問:」, the AI answer as a list (plus whole answers),
 * 「> 正しい指示:」 and 「> 解説:」. Exactly one item of the whole list carries [x].
 */
export function parseCheck(src: string, who = ""): CheckContent {
  const c = parseBlock(src);
  const p = who ? `${who}: ` : "";
  oneCorrect(c.list, `${p}確認`);
  const { statements, whole } = splitWhole(c.list);
  if (statements.length < 2) throw new Error(`${p}「確認」のAIの回答は2つ以上にしてください`);
  return {
    question: need(c.paras[0], `${p}確認の問い`),
    asked: need(c.fields.質問, `${p}質問`),
    statements,
    whole,
    fix: need(c.fields.正しい指示, `${p}正しい指示`),
    explain: need(c.fields.解説, `${p}解説`),
    ...(c.fields.決められないとき ? { undecidable: c.fields.決められないとき } : {}),
  };
}

function need<T>(v: T | undefined, what: string): T {
  if (v === undefined || v === "") throw new Error(`本文に「${what}」がありません`);
  return v;
}

export function oneCorrect(list: Choice[], what: string): Choice[] {
  if (list.length < 2 || list.filter((c) => c.correct).length !== 1)
    throw new Error(`「${what}」は2つ以上の選択肢と、[x] の印1つが必要です`);
  return list;
}

/**
 * The 用語 section: a question, 3 TermPicker words ([x] = the glossary word), 名前 (the
 * sentence naming the word, shown after the pick), できること, 明日の問い. The question
 * must not contain the word, or it would give the answer away.
 */
export function parseTermSection(src: string): TermContent {
  const y = parseBlock(src);
  const list = oneCorrect(y.list, "用語");
  if (list.length !== 3) throw new Error("「用語」の選択肢はちょうど3つにしてください");
  const [a, b, c] = list.map((l) => l.text) as [string, string, string];
  const word = list.find((l) => l.correct)?.text ?? "";
  const question = need(y.paras[0], "用語の問い");
  if (question.includes(word))
    throw new Error(`「用語」の問いに答えの「${word}」が入っています。名前は「> 名前:」に書いてください`);
  return {
    question,
    name: need(y.fields.名前, "名前"),
    choices: [a, b, c],
    word,
    canDo: need(y.fields.できること, "できること"),
    tomorrow: need(y.fields.明日の問い, "明日の問い"),
  };
}

export function parseDrillContent(sections: Record<SectionTitle, string>): DrillContent {
  const q = parseBlock(sections.問い);
  const t = parseBlock(sections.触る);
  return {
    predict: {
      question: need(q.paras[0], "問い"),
      options: oneCorrect(q.list, "問い"),
      answer: need(q.fields.答え, "答え"),
    },
    touch: { instruction: need(t.paras[0], "触る") },
    check: parseCheck(sections.確認),
    ...(REVIEW_FIELD.test(sections.用語)
      ? parseReviewSection(sections.用語)
      : { term: parseTermSection(sections.用語) }),
  };
}
