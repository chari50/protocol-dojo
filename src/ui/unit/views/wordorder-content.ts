import type { SectionTitle } from "../../../content";
import { type Block, type Choice, parseBlock, parseTermSection, type TermContent } from "./drill/content";

export { type Block, type Choice, parseBlock };

/**
 * Reads the four sections of a word-order unit (content/units/1-1.md) into the parts the
 * view shows. The convention is written at the top of that file:
 *   - "- item" lists, "- [x] item" marks the right one (in 確認: the wrong statement)
 *   - "> 見出し: 本文" fixed fields (答え・質問・正しい指示・解説・できること・明日の問い)
 *   - other paragraphs are plain text
 *   - {value} / {measured} are filled in per variant; ==word== highlights.
 *   - 用語: 3 TermPicker words, [x] = the glossary word (parsed by drill/content.ts).
 */
export interface WordorderContent {
  predict: { question: string; options: Choice[]; answer: string };
  touch: { instruction: string };
  check: { question: string; asked: string; statements: Choice[]; fix: string; explain: string };
  term: TermContent;
}

function need<T>(v: T | undefined, what: string): T {
  if (v === undefined || v === "") throw new Error(`wordorder: 本文に「${what}」がありません`);
  return v;
}

function oneCorrect(list: Choice[], what: string): Choice[] {
  if (list.length < 2 || list.filter((c) => c.correct).length !== 1)
    throw new Error(`wordorder: 「${what}」は2つ以上の選択肢と、[x] の印1つが必要です`);
  return list;
}

export function parseWordorderContent(sections: Record<SectionTitle, string>): WordorderContent {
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

/** Fill {value} / {measured} placeholders. */
export function fill(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (all, k: string) => vars[k] ?? all);
}

/** Split text on ==highlight== marks: odd indexes are highlighted. */
export function splitMarks(text: string): string[] {
  return text.split("==");
}
