/**
 * L-358 (and L-055・L-157・L-166・L-187・L-242, the 8th time in 4-7・4-8): the 用語 answer may be
 * used before the 用語 step only in the form that does not give it away — listed together with
 * at least one of the 用語 distractors, in the same role, without saying which is which
 * (「資料には SI 単位・基本単位・工学単位のような言葉が出てきます」). A sentence that uses the word
 * alone puts it next to its own meaning, and the learner copies it into the 用語 pick. A sentence
 * that names a distractor in another role (「瞬時値は差を取りませんが、積算値は…」) gives it away
 * too, so only a list joined by 「・」 counts (inSameList).
 *
 * check:content reads the md only: the 問い (question, options, 答え), the 触る instruction and
 * the whole 確認 (question, 質問, items, 正しい指示, 解説, 決められないとき). Text a view puts in
 * is not in the md: the {answer} and other {vars} are checked by term-company.test.ts, which
 * fills each unit with its view's vars and runs the same check; the view's own 触る text is
 * checked by term-touch.test.ts and each unit's tests.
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

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Whether the sentence lists the word and a distractor side by side, joined by 「・」 with only
 * other list items between them (「SI 単位・基本単位・工学単位」「瞬時値・積算値・定格値」).
 */
export function inSameList(sentence: string, word: string, distractors: readonly string[]): boolean {
  const between = "・(?:[^・、。，,（）()「」]{1,20}・)*?";
  return distractors.some((d) =>
    new RegExp(`${esc(word)}${between}${esc(d)}|${esc(d)}${between}${esc(word)}`).test(sentence),
  );
}

/** Sentences before the 用語 step that use the 用語 answer outside a list with its distractors. */
export function loneTermSentences(sections: Readonly<Record<string, string | undefined>>): {
  word: string;
  sentences: string[];
} {
  const tw = termWords(sections.用語 ?? "");
  if (!tw) return { word: "", sentences: [] };
  const before = ["問い", "触る", "確認"].flatMap((k) => sentencesOf(sections[k] ?? ""));
  const sentences = before.filter((s) => s.includes(tw.word) && !inSameList(s, tw.word, tw.distractors));
  return { word: tw.word, sentences };
}

/** The word is the unit's subject: the 予想・触る・確認 are about it and say it as plain usage. */
const TOPIC =
  "語が単元の主題で、問い・触る・確認がその物を指して使っている。誤りの語と並べる形への書き換えは未着手";
/** L-013's 「前の画面で語を1回使う」, written before L-358: one sentence of 解説 or an item. */
const ONCE =
  "L-013 の「用語の前の画面で語を1回使う」で書いた1文（解説・選択肢）。誤りの語と並べる形への書き換えは未着手";

/** The word and a distractor stand side by side as opposites (「10進数と16進数」), not as a list. */
const CONTRAST =
  "語と誤りの語が、列挙ではなく対比の役割で並んでいる（L-358 の検査を「・」の列挙に絞った #51 で見つかった）。列挙の形への書き換えは未着手";

/**
 * Units whose md still uses the 用語 answer alone before the 用語 step (warnings until fixed;
 * remove an entry when its unit is fixed — term-company.test.ts fails on a stale entry).
 * Taken on 2026-12-02 from origin/main 17c33e6 (#49); 1-3・1-8・1-9 removed after #50 (089c165);
 * 1-3・4-3 added when #51 narrowed the check to 「・」 lists. New units are never added.
 */
export const TERM_COMPANY_KNOWN: Readonly<Record<string, string>> = {
  "1-1": TOPIC,
  "1-3": CONTRAST,
  "1-4": ONCE,
  "1-5": TOPIC,
  "1-7":
    "語（アドレス）が「IP アドレス」の一部として出る（機器の IP アドレスとユニットID）。IP アドレスを別の言い方にする書き換えは未着手",
  "2-3": TOPIC,
  "2-4": ONCE,
  "2-5": ONCE,
  "2-6": ONCE,
  "3-1":
    "触るの指示の1文（「設計図書のポイントリストから2行を選びました」）で語を使っている。誤りの語と並べる形への書き換えは未着手",
  "3-2": TOPIC,
  "3-3": TOPIC,
  "3-5": ONCE,
  "3-6": ONCE,
  "3-7": ONCE,
  "3-8": ONCE,
  "4-2": TOPIC,
  "4-3": CONTRAST,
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
      `用語の問いより前の文「${s}」に、用語の答え「${word}」が、用語の誤りの語と「・」で並ぶ列挙の外に出ています。誤りの語と同じ役割で「・」でつないで並べるか、語を外してください（L-358・L-246）。`,
  );
  return id in TERM_COMPANY_KNOWN ? { failures: [], warnings: msgs } : { failures: msgs, warnings: [] };
}
