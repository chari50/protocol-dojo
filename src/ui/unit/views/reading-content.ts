import type { SectionTitle } from "../../../content";
import { type Choice, parseBlock } from "./wordorder-content";

/**
 * Reads the four sections of a theme-2 unit (content/units/2-*.md) into what the
 * reading views show. Same body convention as 1-1 (see the comment at the top of each
 * unit file), except that 用語 lists the 3 words offered to the glossary picker, with [x]
 * on the term's own word, and has no 名前・定義 fields (the glossary card supplies them).
 */
export interface ReadingContent {
  predict: { question: string; options: Choice[]; answer: string };
  touch: { instruction: string };
  check: { question: string; asked: string; statements: Choice[]; fix: string; explain: string };
  term: { intro: string; choices: [string, string, string]; word: string; canDo: string; tomorrow: string };
}

function need<T>(v: T | undefined, what: string): T {
  if (v === undefined || v === "") throw new Error(`reading: 本文に「${what}」がありません`);
  return v;
}

function oneCorrect(list: Choice[], what: string): Choice[] {
  if (list.length < 2 || list.filter((c) => c.correct).length !== 1) {
    throw new Error(`reading: 「${what}」は2つ以上の選択肢と、[x] の印1つが必要です`);
  }
  return list;
}

export function parseReadingContent(sections: Record<SectionTitle, string>): ReadingContent {
  const q = parseBlock(sections.問い);
  const t = parseBlock(sections.触る);
  const c = parseBlock(sections.確認);
  const y = parseBlock(sections.用語);
  const chips = oneCorrect(y.list, "用語");
  if (chips.length !== 3) throw new Error("reading: 「用語」の選択肢は3つにしてください");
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
    term: {
      intro: need(y.paras[0], "用語"),
      choices: chips.map((ch) => ch.text) as [string, string, string],
      word: chips.find((ch) => ch.correct)?.text ?? "",
      canDo: need(y.fields.できること, "できること"),
      tomorrow: need(y.fields.明日の問い, "明日の問い"),
    },
  };
}
