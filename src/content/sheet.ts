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
 */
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
): string {
  const parts = [`# ${unit.id} ${unit.title}`];
  const headed = SECTION_TITLES.some((t) => hasAnswers(unit.sections[t]));
  for (const title of SECTION_TITLES) {
    const text = sheetSection(unit.sections[title], vars);
    if (text === "") continue;
    parts.push(headed ? `## ${title}\n\n${text}` : text);
  }
  return `${parts.join("\n\n")}\n`;
}
