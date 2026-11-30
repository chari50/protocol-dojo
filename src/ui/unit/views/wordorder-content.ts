import type { SectionTitle } from "../../../content";

/**
 * Reads the four sections of a word-order unit (content/units/1-1.md) into the parts the
 * view shows. The convention is written at the top of that file:
 *   - "- item" lists, "- [x] item" marks the right one (in 確認: the wrong statement)
 *   - "> 見出し: 本文" fixed fields (答え・質問・正しい指示・解説・名前・定義・できること・明日の問い)
 *   - other paragraphs are plain text
 *   - {value} / {measured} are filled in per variant; ==word== highlights; ［word］ is a blank.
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

export interface WordorderContent {
  predict: { question: string; options: Choice[]; answer: string };
  touch: { instruction: string };
  check: { question: string; asked: string; statements: Choice[]; fix: string; explain: string };
  term: {
    intro: string;
    name: string;
    definition: string;
    chips: Choice[];
    canDo: string;
    tomorrow: string;
  };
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
  const y = parseBlock(sections.用語);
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
      name: need(y.fields.名前, "名前"),
      definition: need(y.fields.定義, "定義"),
      chips: oneCorrect(y.list, "用語"),
      canDo: need(y.fields.できること, "できること"),
      tomorrow: need(y.fields.明日の問い, "明日の問い"),
    },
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

/** Split a definition on its ［blank］: [before, blank word, after]. */
export function splitBlank(text: string): [string, string, string] {
  const m = /^(.*?)［(.+?)］(.*)$/.exec(text);
  return m ? [m[1] ?? "", m[2] ?? "", m[3] ?? ""] : [text, "", ""];
}
