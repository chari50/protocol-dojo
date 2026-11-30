import { SECTION_TITLES, type Unit } from "./schema";

/**
 * `npm run sheet` (scripts/sheet.ts): a unit as a question sheet without its answers,
 * for reading the questions cold (a persona hearing, a review before publishing).
 * Pure: give it a parsed unit and the values for its {placeholders}.
 *
 * - "- [x]" (the answer mark) becomes a plain "- ".
 * - The fields that give the answer away are left out: 答え・正しい指示・解説・決められないとき・名前・できること.
 * - {placeholders} are filled with `vars` (the first version's values); unknown ones stay.
 * - HTML comments (notes for authors) are left out.
 * - A unit without questions (no "- [x]" anywhere: u0, the sample) is printed without
 *   section headings, since it is read straight through.
 * - A unit with questions starts with SHEET_ORDER_NOTE: a sheet shows every section at
 *   once, and a later section (the 用語 question) can give an earlier answer away.
 * - `touch` is the 触る screen as text (what the learner reads there before 確認: the
 *   words, the controls, the replies). It goes at the end of the 触る section, so the
 *   sheet asks about what the learner has actually seen.
 * - `stages` are the figures shown next to the 問い and the 確認 (premises such as
 *   「1回 0.2秒」), as text. Each goes at the top of its section (L-053).
 */
export const SHEET_ORDER_NOTE = "> 上の節から順に解き、下の節を先に読まないでください。";

export const SHEET_HIDDEN_FIELDS = [
  "答え",
  "正しい指示",
  "解説",
  "決められないとき",
  "名前",
  "できること",
] as const;

const HIDDEN = new RegExp(`^>\\s?(?:${SHEET_HIDDEN_FIELDS.join("|")})[:：]`);

function fillVars(text: string, vars: Readonly<Record<string, string>>): string {
  return text.replace(/\{(\w+)\}/g, (all, k: string) => vars[k] ?? all);
}

/** One section's text, without answers. Blocks are separated by blank lines. */
export function sheetSection(src: string, vars: Readonly<Record<string, string>> = {}): string {
  const blocks = src
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/\r?\n\s*\r?\n/)
    .map((b) => b.trim())
    .filter((b) => b !== "" && !HIDDEN.test(b));
  return blocks
    .map((b) =>
      fillVars(
        b
          .split(/\r?\n/)
          .map((l) => l.replace(/^(\s*)- \[[xX ]\] /, "$1- "))
          .join("\n"),
        vars,
      ),
    )
    .join("\n\n");
}

const hasAnswers = (src: string) => /^\s*- \[[xX]\] /m.test(src);

/** The whole sheet of one unit, as Markdown. */
export function questionSheet(
  unit: Pick<Unit, "id" | "title" | "sections">,
  vars: Readonly<Record<string, string>> = {},
  touch = "",
  stages: Readonly<{ predict?: string; check?: string }> = {},
): string {
  const parts = [`# ${unit.id} ${unit.title}`];
  const headed = SECTION_TITLES.some((t) => hasAnswers(unit.sections[t]));
  if (headed) parts.push(SHEET_ORDER_NOTE);
  for (const title of SECTION_TITLES) {
    let text = sheetSection(unit.sections[title], vars);
    const stage = (title === "問い" ? stages.predict : title === "確認" ? stages.check : undefined)?.trim();
    if (stage && text !== "") text = `${stage}\n\n${text}`;
    if (title === "触る" && touch.trim() !== "")
      text = text === "" ? touch.trim() : `${text}\n\n${touch.trim()}`;
    if (text === "") continue;
    parts.push(headed ? `## ${title}\n\n${text}` : text);
  }
  return `${parts.join("\n\n")}\n`;
}
