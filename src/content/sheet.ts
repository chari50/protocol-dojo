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
 * - The texts shown after a pick and before the 用語 question (問い's 答え, 確認's 正しい指示
 *   and 解説) go at the end of their section under SHEET_REVEAL_NOTE, without the "> " mark,
 *   so a reader can find the term's word leaking there (L-316).
 * - `afterTerm` is what 用語と完了 shows once the term is added (a drill unit's AfterTerm card,
 *   such as what the product does). It goes in the 用語 section under SHEET_AFTER_TERM_NOTE,
 *   before 「> 明日の問い:」 as on the screen (at the end when there is none), so a reader
 *   sees every sentence of the unit in the screen's order. A unit whose 用語 has no question but
 *   「> 見直す語:」 cards (8-7) gets SHEET_REVIEW_NOTE instead: its afterTerm lines are the
 *   opened cards (word and definition) and then the card.
 * - `uses` is the 「使う言葉」 row at the unit's entrance (its `requires`, each opening a 前提カード),
 *   one line per concept. It goes under SHEET_USES_NOTE right below the title and order note,
 *   since the learner can open those cards before the 問い.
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

/** Fields shown on screen after a pick, before the 用語 question, by section. */
export const SHEET_REVEALED: Readonly<Partial<Record<string, readonly string[]>>> = {
  問い: ["答え"],
  確認: ["正しい指示", "解説"],
};

export const SHEET_AFTER_TERM_NOTE =
  "用語を選んだあとに出る文（用語の答えを決めてから読んでください。「できること」「明日の問い」の上に出ます）:";

export const SHEET_REVIEW_NOTE =
  "カードをすべて開いたあとに出る文（観点ごとに語を思い出してから読んでください。「できること」「明日の問い」の上に出ます）:";

export const SHEET_USES_NOTE =
  "画面の入口の「使う言葉」の前提カード（語の名前は画面に出ていますが、カードは押したときだけ出ます。押さずに解けるなら読まないでください）:";

/**
 * One 前提カード as the sheet lists it, in the card's order: 「名前: 短い説明」, then the
 * picture (its label and lines), the note and the card's own 「この言葉を教える単元」 line, each
 * indented under it. The unit number is only the one the card shows, so it is not mixed with the
 * units an explanation points back to.
 */
export function primerSheetLine(
  concept: { name: string; short: string },
  primer?: { figure?: { label: string; lines: string[] }; note: string },
  where?: string,
): string {
  const more: string[] = [];
  if (primer?.figure)
    more.push(
      `図「${primer.figure.label}」: ${primer.figure.lines.map((l) => l.replace(/\s+/g, " ").trim()).join(" / ")}`,
    );
  if (primer?.note) more.push(primer.note.replace(/\n/g, " "));
  if (where) more.push(where);
  return [`${concept.name}: ${concept.short}`, ...more.map((m) => `  ${m}`)].join("\n");
}

const REVIEW_FIELD = /^>\s?見直す語[:：]/m;

export const SHEET_REVEAL_NOTE =
  "選んだあとに出る文（この節の答えを決めてから読んでください。用語の問いより前に画面に出ます）:";

/** The revealed fields of one section, as "- 名前: 文" lines (in the section's order). */
export function revealedLines(
  src: string,
  fields: readonly string[],
  vars: Readonly<Record<string, string>> = {},
): string[] {
  const re = new RegExp(`^>\\s?(${fields.join("|")})[:：]\\s*([\\s\\S]*)$`);
  return src
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/\r?\n\s*\r?\n/)
    .map((b) => re.exec(b.trim()))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => `- ${m[1]}: ${fillVars((m[2] ?? "").replace(/\r?\n>\s?/g, " ").trim(), vars)}`);
}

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
  unit: Pick<Unit, "id" | "title" | "sections"> & Partial<Pick<Unit, "intro">>,
  vars: Readonly<Record<string, string>> = {},
  touch = "",
  stages: Readonly<{ predict?: string; check?: string }> = {},
  afterTerm: readonly string[] = [],
  uses: readonly string[] = [],
): string {
  const parts = [`# ${unit.id} ${unit.title}`];
  const headed = SECTION_TITLES.some((t) => hasAnswers(unit.sections[t]));
  if (headed) parts.push(SHEET_ORDER_NOTE);
  if (uses.length) parts.push(`${SHEET_USES_NOTE}\n\n${uses.map((l) => `- ${l}`).join("\n")}`);
  // 「前提」 pages come before the 問い, as on the screen.
  const fillVars = (t: string) => t.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
  for (const page of unit.intro ?? [])
    parts.push(`## 前提${page.title ? ` ${fillVars(page.title)}` : ""}\n\n${fillVars(page.body)}`);
  for (const title of SECTION_TITLES) {
    let text = sheetSection(unit.sections[title], vars);
    const stage = (title === "問い" ? stages.predict : title === "確認" ? stages.check : undefined)?.trim();
    if (stage && text !== "") text = `${stage}\n\n${text}`;
    if (title === "触る" && touch.trim() !== "")
      text = text === "" ? touch.trim() : `${text}\n\n${touch.trim()}`;
    const fields = SHEET_REVEALED[title];
    const shown = fields && headed ? revealedLines(unit.sections[title], fields, vars) : [];
    if (shown.length && text !== "") text = `${text}\n\n${SHEET_REVEAL_NOTE}\n\n${shown.join("\n")}`;
    if (title === "用語" && afterTerm.length && text !== "") {
      const note = REVIEW_FIELD.test(unit.sections[title]) ? SHEET_REVIEW_NOTE : SHEET_AFTER_TERM_NOTE;
      const card = `${note}\n\n${afterTerm.map((l) => `- ${l}`).join("\n")}`;
      const at = text.search(/^> 明日の問い[:：]/m);
      text = at < 0 ? `${text}\n\n${card}` : `${text.slice(0, at)}${card}\n\n${text.slice(at)}`;
    }
    if (text === "") continue;
    parts.push(headed ? `## ${title}\n\n${text}` : text);
  }
  return `${parts.join("\n\n")}\n`;
}
