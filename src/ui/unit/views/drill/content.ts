import type { SectionTitle } from "../../../../content";

/**
 * Reads the four sections of a drill unit (1-5, 1-6, 1-7) into the parts the shared
 * steps show. Same body syntax as 1-4 (see the comment at the top of content/units/1-4.md):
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
  check: { question: string; asked: string; statements: Choice[]; fix: string; explain: string };
  term: TermContent;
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
  const c = parseBlock(sections.確認);
  return {
    predict: {
      question: need(q.paras[0], "問い"),
      options: oneCorrect(q.list, "問い"),
      answer: need(q.fields.答え, "答え"),
    },
    touch: { instruction: need(t.paras[0], "触る") },
    check: {
      question: need(c.paras[0], "確認の問い"),
      asked: need(c.fields.質問, "質問"),
      statements: oneCorrect(c.list, "確認"),
      fix: need(c.fields.正しい指示, "正しい指示"),
      explain: need(c.fields.解説, "解説"),
    },
    term: parseTermSection(sections.用語),
  };
}
