import type { Unit } from "../../content";

/** What U0 shows, read from content/units/u0.md (see the comment at the top of that file). */
export interface IntroContent {
  /** Page 1 heading. */
  lead: string;
  /** Page 1: the words and their one-line meanings. */
  terms: { word: string; meaning: string }[];
  /** Page 2 heading. */
  ahuHeading: string;
  /** Page 2 paragraphs. */
  ahuBody: string[];
  /** The closing sentence that leads to the first unit. */
  bridge: string;
}

const lines = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("<!--"));

const paragraphs = (s: string) =>
  s
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, "").trim())
    .filter(Boolean);

export function introContent(unit: Pick<Unit, "sections">): IntroContent {
  const { 問い, 触る, 確認, 用語 } = unit.sections;
  const terms: IntroContent["terms"] = [];
  for (const l of lines(触る)) {
    const m = /^[-*]\s*([^:：]+)[:：]\s*(.+)$/.exec(l);
    if (m?.[1] && m[2]) terms.push({ word: m[1].trim(), meaning: m[2].trim() });
  }
  const check = paragraphs(確認);
  return {
    lead: lines(問い)[0] ?? "",
    terms,
    ahuHeading: check[0] ?? "",
    ahuBody: check.slice(1),
    bridge: paragraphs(用語).join(""),
  };
}
