/**
 * L-358 (and L-055・L-157・L-166・L-187・L-242, the 8th time in 4-7・4-8): the 用語 answer may be
 * used before the 用語 step only in the form that does not give it away — in the same sentence
 * as at least one of the 用語 distractors, in the same role, without saying which is which
 * (「資料には SI 単位・基本単位・工学単位のような言葉が出てきます」). A sentence that uses the word
 * alone puts it next to its own meaning, and the learner copies it into the 用語 pick.
 *
 * Checked on what the md shows before the 用語 step: the 問い (question, options, 答え), the
 * 触る instruction and the whole 確認 (question, 質問, items, 正しい指示, 解説, 決められないとき).
 * The view's own 触る text is checked by the views' tests (term-touch.test.ts).
 *
 * A unit listed in TERM_COMPANY_KNOWN is reported as a warning instead of a failure (a ratchet:
 * the list only shrinks). Each entry says why it is still there.
 */

export interface TermWords {
  word: string;
  distractors: string[];
}

/** The 用語 answer ([x]) and the other two words of the 用語 section, or null. */
export function termWords(term: string): TermWords | null {
  const items = term
    .split(/\r?\n/)
    .map((l) => /^- (\[x\] )?(.+)$/.exec(l.trim()))
    .filter((m): m is RegExpExecArray => m !== null);
  const word = items.find((m) => m[1])?.[2]?.trim();
  if (!word) return null;
  return { word, distractors: items.filter((m) => !m[1]).map((m) => (m[2] ?? "").trim()) };
}

/** The sentences of a section as the screen shows them (comments and ==marks== dropped). */
export function sentencesOf(src: string): string[] {
  return src
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/==/g, "")
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:- (?:\[x\] )?|> (?:[^:：]{1,12}[:：])?\s*)/, "").trim())
    .flatMap((l) => l.split(/(?<=[。？])/))
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Sentences before the 用語 step that use the 用語 answer without one of its distractors. */
export function loneTermSentences(sections: Readonly<Record<string, string | undefined>>): {
  word: string;
  sentences: string[];
} {
  const tw = termWords(sections.用語 ?? "");
  if (!tw) return { word: "", sentences: [] };
  const before = ["問い", "触る", "確認"].flatMap((k) => sentencesOf(sections[k] ?? ""));
  const sentences = before.filter((s) => s.includes(tw.word) && !tw.distractors.some((d) => s.includes(d)));
  return { word: tw.word, sentences };
}

/** The word is the unit's subject: the 予想・触る・確認 are about it and say it as plain usage. */
const TOPIC =
  "語が単元の主題で、問い・触る・確認がその物を指して使っている。誤りの語と並べる形への書き換えは未着手";
/** L-013's 「前の画面で語を1回使う」, written before L-358: one sentence of 解説 or an item. */
const ONCE =
  "L-013 の「用語の前の画面で語を1回使う」で書いた1文（解説・選択肢）。誤りの語と並べる形への書き換えは未着手";

/**
 * Units whose md still uses the 用語 answer alone before the 用語 step (warnings until fixed;
 * remove an entry when its unit is fixed — term-company.test.ts fails on a stale entry).
 * Taken on 2026-12-02 from origin/main 17c33e6 (#49); new units are never added.
 */
export const TERM_COMPANY_KNOWN: Readonly<Record<string, string>> = {
  "1-1": TOPIC,
  "1-3": TOPIC,
  "1-4": TOPIC,
  "1-5": TOPIC,
  "1-7": TOPIC,
  "1-8": TOPIC,
  "1-9": TOPIC,
  "2-3": TOPIC,
  "2-4": ONCE,
  "2-5": TOPIC,
  "2-6": ONCE,
  "3-1": ONCE,
  "3-2": TOPIC,
  "3-3": TOPIC,
  "3-5": ONCE,
  "3-6": ONCE,
  "3-7": ONCE,
  "3-8": ONCE,
  "4-2": TOPIC,
  "4-4": ONCE,
  "4-5": ONCE,
  "4-6": ONCE,
  "5-3": ONCE,
  "6-1": TOPIC,
  "6-2": TOPIC,
  "6-3": ONCE,
  "6-4": ONCE,
  "7-1": ONCE,
  "7-2": ONCE,
  "7-3": ONCE,
  "7-4": ONCE,
  "8-2": TOPIC,
};

export function checkTermCompany(
  id: string,
  sections: Readonly<Record<string, string | undefined>>,
): { failures: string[]; warnings: string[] } {
  const { word, sentences } = loneTermSentences(sections);
  const msgs = sentences.map(
    (s) =>
      `用語の問いより前の文「${s}」に、用語の答え「${word}」が、用語の誤りの語と並ばずに出ています。誤りの語と同じ役割で並べるか、語を外してください（L-358・L-246）。`,
  );
  return id in TERM_COMPANY_KNOWN ? { failures: [], warnings: msgs } : { failures: msgs, warnings: [] };
}
