import { z } from "zod";
import conceptsData from "../../content/concepts.json";
import type { ProbeStep, Unit } from "./schema";

/**
 * Concepts (curriculum B-2): smaller than a unit, "one thing that, once known, makes
 * the next thing understandable". The source of truth is content/concepts.json. Which
 * unit teaches a concept is never written on the concept: it is computed from the units'
 * frontmatter (teaches / introduces), so a renumbered unit needs no change here.
 * Concept ids never appear on screen; only `name` does.
 */
export const conceptSchema = z
  .object({
    id: z.string().regex(/^[A-Z]+-[A-Z0-9]+$/, "id は NUM-REG の形にしてください"),
    name: z.string().min(1),
    /** One sentence (です・ます) shown on the 前提カード. */
    short: z.string().min(1).max(120),
    /** Concepts this one builds on (curriculum B-3). Must not form a cycle. */
    needs: z.array(z.string()),
    aliases: z
      .object({
        en: z.string().min(1).optional(),
        /** Words really used on site only (no coinages). Empty when no source can be named. */
        site: z.array(z.string().min(1)),
        /** The same thing in IT words. */
        it: z.string().min(1).optional(),
      })
      .strict(),
    /** Glossary term that names this concept, when there is one. */
    term_id: z.string().min(1).optional(),
    /** content/concept-primers/<id>.md: the picture and one more sentence of the card. */
    primer: z
      .string()
      .regex(/^concept-primers\/[A-Z]+-[A-Z0-9]+\.md$/)
      .optional(),
    /**
     * Words in a unit's text that stand for this concept. The first one found in a
     * paragraph is dotted and opens the card (only for the unit's `requires`).
     */
    match: z.array(z.string().min(1)).optional(),
  })
  .strict();

export type Concept = z.infer<typeof conceptSchema>;

export class ConceptsError extends Error {}

/** Parse content/concepts.json. Throws ConceptsError listing every problem. */
export function parseConcepts(data: unknown): Concept[] {
  const r = z.array(conceptSchema).safeParse(data);
  if (!r.success) {
    throw new ConceptsError(
      r.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("\n"),
    );
  }
  return r.data;
}

/** Every concept, bundled. */
export const concepts: readonly Concept[] = parseConcepts(conceptsData);
const byId = new Map(concepts.map((c) => [c.id, c]));

export function findConcept(id: string): Concept | undefined {
  return byId.get(id);
}

// ---------------------------------------------------------------- course order

/** Rank of a unit id in the course: u0, 1-1, 1-2, … 8-9 (number order = recommended order). */
export function unitRank(id: string): number {
  if (id === "u0") return 0;
  const m = /^([1-8])-([1-9])$/.exec(id);
  return m ? Number(m[1]) * 100 + Number(m[2]) : Number.MAX_SAFE_INTEGER;
}

type CourseUnit = Pick<Unit, "id" | "hidden">;

/** The units a learner can open, in course order (theme, then number). */
export function courseOrder<U extends CourseUnit>(list: readonly U[]): U[] {
  return list.filter((u) => !u.hidden).sort((a, b) => unitRank(a.id) - unitRank(b.id));
}

type ConceptUnit = Pick<Unit, "id" | "hidden" | "teaches" | "introduces">;

/**
 * 「この言葉を教える単元」: the first unit in course order whose `teaches` has the concept;
 * failing that, the first whose `introduces` has it. Undefined while no unit has it.
 */
export function teachingUnit<U extends ConceptUnit>(conceptId: string, list: readonly U[]): U | undefined {
  const order = courseOrder(list);
  return (
    order.find((u) => u.teaches?.includes(conceptId)) ?? order.find((u) => u.introduces?.includes(conceptId))
  );
}

// ---------------------------------------------------------------- choices

/** The list items ("- …" / "- [x] …") of a section, in file order. Indexes are `choice` numbers. */
export function stepItems(section: string): { text: string; marked: boolean }[] {
  const out: { text: string; marked: boolean }[] = [];
  for (const line of section.split(/\r?\n/)) {
    const m = /^- (\[x\] )?(.+)$/.exec(line.trim());
    if (m?.[2]) out.push({ text: m[2].trim(), marked: Boolean(m[1]) });
  }
  return out;
}

const WHOLE_IDS: Record<string, string> = {
  none: "誤りはない",
  undecidable: "この情報では決められない",
  missing: "足りないものがある",
};

/**
 * The 確認 choice a check_answer event names, as an index into the 確認 list items.
 * Reads `choice_index` when the event has it, else the older `answer` field
 * ("statement-<n>": the n-th item that is not a whole answer; "none" / "undecidable" /
 * "missing": the whole answer with that label). Null when it cannot be read.
 */
export function checkChoiceIndex(
  unit: Pick<Unit, "sections">,
  payload: Record<string, unknown>,
): number | null {
  const items = stepItems(unit.sections.確認);
  const direct = payload.choice_index;
  if (typeof direct === "number" && Number.isInteger(direct) && direct >= 0 && direct < items.length)
    return direct;
  const answer = payload.answer;
  if (typeof answer !== "string") return null;
  const wholeLabels = new Set(Object.values(WHOLE_IDS));
  const st = /^statement-(\d+)$/.exec(answer);
  if (st) {
    let n = Number(st[1]);
    for (let i = 0; i < items.length; i++) {
      if (wholeLabels.has(items[i]?.text ?? "")) continue;
      if (n === 0) return i;
      n--;
    }
    return null;
  }
  const label = WHOLE_IDS[answer];
  if (!label) return null;
  const i = items.findIndex((it) => it.text === label);
  return i < 0 ? null : i;
}

/** The concepts a wrong choice points at (its `choice_concepts`), or []. */
export function choiceConcepts(
  unit: Pick<Unit, "choice_concepts">,
  step: ProbeStep,
  choice: number,
): readonly string[] {
  return unit.choice_concepts?.find((c) => c.step === step && c.choice === choice)?.concepts ?? [];
}

/** At most this many words are offered after one wrong 確認 answer. */
export const MAX_OFFERED = 2;

/**
 * The concepts the 戻るカード (BacktrackPanel) shows after a wrong 確認 answer of item
 * `choice` (file index): the item's check `choice_concepts` without repeats, leaving out
 * what this unit itself teaches or introduces, at most MAX_OFFERED. The unit's own
 * concepts stay in choice_concepts (wordStates still marks them 「見直すとよい」) but are
 * never shown here: there is no earlier unit to go back to, and their card would name the
 * 用語 answer before the 用語 step (L-315). Predict-step choice_concepts are never offered.
 */
export function offeredConcepts(
  unit: Pick<Unit, "choice_concepts" | "teaches" | "introduces">,
  choice: number,
): string[] {
  const own = new Set([...(unit.teaches ?? []), ...(unit.introduces ?? [])]);
  return [...new Set(choiceConcepts(unit, "check", choice))]
    .filter((id) => !own.has(id))
    .slice(0, MAX_OFFERED);
}

/** The concepts a step's question probes, or []. */
export function probeConcepts(unit: Pick<Unit, "probes">, step: ProbeStep): readonly string[] {
  return unit.probes?.filter((p) => p.step === step).flatMap((p) => p.concepts) ?? [];
}

// ---------------------------------------------------------------- dotted words

export interface TextPart {
  text: string;
  /** Set when this part is a word that opens the card of that concept. */
  concept?: string;
}

/**
 * Split a paragraph so that the first word standing for each of `conceptIds` (by the
 * concepts' `match` words; the longest match wins at a position) becomes its own part.
 * Later occurrences stay plain text: one dotted word per concept and paragraph.
 */
export function markTerms(
  text: string,
  conceptIds: readonly string[],
  find: (id: string) => Concept | undefined = findConcept,
): TextPart[] {
  const words: { word: string; concept: string }[] = [];
  for (const id of conceptIds) for (const w of find(id)?.match ?? []) words.push({ word: w, concept: id });
  words.sort((a, b) => b.word.length - a.word.length);
  const done = new Set<string>();
  const parts: TextPart[] = [];
  let plain = "";
  let i = 0;
  while (i < text.length) {
    const hit = words.find((w) => !done.has(w.concept) && text.startsWith(w.word, i));
    if (hit) {
      if (plain) parts.push({ text: plain });
      plain = "";
      parts.push({ text: hit.word, concept: hit.concept });
      done.add(hit.concept);
      i += hit.word.length;
    } else {
      plain += text[i];
      i++;
    }
  }
  if (plain) parts.push({ text: plain });
  return parts;
}

// ---------------------------------------------------------------- primers

export interface Primer {
  /** The picture: a few short lines drawn in a fixed-width box. */
  figure?: { label: string; lines: string[] };
  /** One or two more sentences. */
  note: string;
}

/**
 * Read a primer file: an optional fenced block "```fig <label>" … "```" (the picture,
 * its label read out to screen readers) and the text after it. HTML comments are dropped.
 */
export function parsePrimer(src: string): Primer {
  const text = src.replace(/<!--[\s\S]*?-->/g, "").trim();
  const m = /```fig[ \t]*([^\n]*)\n([\s\S]*?)\n```/.exec(text);
  const note = (m ? text.replace(m[0], "") : text)
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.replace(/\s*\r?\n\s*/g, ""))
    .filter(Boolean)
    .join("\n");
  if (!m) return { note };
  return { figure: { label: (m[1] ?? "").trim(), lines: (m[2] ?? "").split(/\r?\n/) }, note };
}
