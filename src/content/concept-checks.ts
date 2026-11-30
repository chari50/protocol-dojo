import { type Concept, courseOrder, stepItems, unitRank } from "./concepts";
import type { ProbeStep, Unit } from "./schema";

/**
 * The concept checks of curriculum 0-3 段階0 (run by `npm run check:content` through
 * checkUnits). Pure: units (already parsed), concepts (already validated) and the primer
 * files that exist. Failures block publishing; warnings never do.
 *
 * The course is being built a few units at a time, so a concept that no unit teaches
 * yet is a warning, not a failure: checks 3, 5, 6 and 7 fail only when a unit that
 * teaches the concept exists but is in the wrong place. They become strict by
 * themselves as units are added.
 */
export interface ConceptCheckResult {
  /** Problems of content/concepts.json itself (and of the course as a whole). */
  failures: string[];
  warnings: string[];
  /** Problems of one unit, by unit id. */
  units: Map<string, { failures: string[]; warnings: string[] }>;
}

const STEP_SECTION: Record<ProbeStep, "問い" | "確認"> = { predict: "問い", check: "確認" };
const STEP_LABEL: Record<ProbeStep, string> = { predict: "予想", check: "確認" };

export function checkConcepts(
  allUnits: readonly Unit[],
  concepts: readonly Concept[],
  primers: ReadonlySet<string>,
): ConceptCheckResult {
  const out: ConceptCheckResult = { failures: [], warnings: [], units: new Map() };
  const of = (id: string) => {
    let r = out.units.get(id);
    if (!r) {
      r = { failures: [], warnings: [] };
      out.units.set(id, r);
    }
    return r;
  };
  const byId = new Map(concepts.map((c) => [c.id, c]));
  const name = (id: string) => byId.get(id)?.name ?? id;
  const label = (id: string) => `${id}（${name(id)}）`;
  const units = courseOrder(allUnits);
  const rank = (u: Pick<Unit, "id">) => unitRank(u.id);

  // Duplicate ids in the file.
  const seen = new Set<string>();
  for (const c of concepts) {
    if (seen.has(c.id)) out.failures.push(`概念ID ${c.id} が2回あります。`);
    seen.add(c.id);
  }

  // 1. Every concept id exists.
  for (const c of concepts) {
    for (const n of c.needs)
      if (!byId.has(n))
        out.failures.push(`${label(c.id)} の needs にある ${n} が concepts.json にありません。`);
  }
  for (const u of units) {
    for (const [field, ids] of Object.entries(unitConceptFields(u))) {
      for (const id of ids)
        if (!byId.has(id))
          of(u.id).failures.push(`${field} の ${id} が content/concepts.json にありません。`);
    }
  }

  // 2. needs has no cycle.
  const cycle = findCycle(concepts);
  if (cycle) out.failures.push(`needs が輪になっています: ${cycle.join(" → ")}。`);

  // 3. Each concept is taught by exactly one unit.
  const teachers = new Map<string, Unit[]>();
  const introducers = new Map<string, Unit[]>();
  for (const u of units) {
    for (const id of u.teaches ?? []) teachers.set(id, [...(teachers.get(id) ?? []), u]);
    for (const id of u.introduces ?? []) introducers.set(id, [...(introducers.get(id) ?? []), u]);
  }
  const untaught: string[] = [];
  for (const c of concepts) {
    const t = teachers.get(c.id) ?? [];
    if (t.length > 1)
      out.failures.push(
        `${label(c.id)} を teaches に持つ単元が ${t.map((u) => u.id).join("・")} の2つ以上あります。teaches は1単元にして、ほかは deepens にしてください。`,
      );
    if (t.length === 0) untaught.push(c.id);
  }
  if (untaught.length)
    out.warnings.push(
      `まだどの単元の teaches にもない概念が ${untaught.length} 個あります（単元を作ると消えます）: ${untaught.join("・")}`,
    );

  // Where a unit may get a concept from: teaches or introduces of an earlier unit.
  const knownBefore = (u: Unit, id: string) =>
    [...(teachers.get(id) ?? []), ...(introducers.get(id) ?? [])].some((v) => rank(v) < rank(u));
  const anyUnitHas = (id: string) => (teachers.get(id)?.length ?? 0) + (introducers.get(id)?.length ?? 0) > 0;

  for (const u of units) {
    if (!hasConceptFields(u)) continue;
    const r = of(u.id);
    const requires = u.requires ?? [];
    const own = new Set([...(u.teaches ?? []), ...(u.introduces ?? []), ...(u.deepens ?? [])]);

    if (!u.level) r.warnings.push("level（intro・basic・practice・deep）がありません。");

    // 4. requires does not overlap teaches / introduces / deepens.
    for (const id of requires)
      if (own.has(id))
        r.failures.push(`${label(id)} が requires と teaches・introduces・deepens の両方にあります。`);

    // 5. Order: what a unit requires comes from an earlier unit.
    for (const id of requires) {
      if (!byId.has(id)) continue;
      if (u.level === "deep") {
        const required = [...(teachers.get(id) ?? []), ...(introducers.get(id) ?? [])].some(
          (v) => v.required,
        );
        if (!required && anyUnitHas(id))
          r.failures.push(
            `requires の ${label(id)} を教える必修の単元がありません（深掘りの単元の前提は必修の単元で教えます）。`,
          );
        else if (!anyUnitHas(id)) r.warnings.push(`requires の ${label(id)} を教える単元がまだありません。`);
        continue;
      }
      if (knownBefore(u, id)) continue;
      if (anyUnitHas(id))
        r.failures.push(
          `requires の ${label(id)} を教える単元（${unitsHaving(id, teachers, introducers)}）が、コースの順でこの単元より後ろです。`,
        );
      else r.warnings.push(`requires の ${label(id)} を教える単元がまだありません。`);
    }

    // 6. needs: what a unit teaches is built on what it requires or what came before.
    const available = new Set([...requires, ...(u.teaches ?? []), ...(u.introduces ?? [])]);
    for (const id of [...(u.teaches ?? []), ...(u.introduces ?? [])]) {
      for (const n of byId.get(id)?.needs ?? []) {
        if (available.has(n) || knownBefore(u, n)) continue;
        if (anyUnitHas(n))
          r.failures.push(
            `${label(id)} の前提 ${label(n)} が、この単元の requires にも、前の単元にもありません。requires に足してください。`,
          );
        else
          r.warnings.push(
            `${label(id)} の前提 ${label(n)} を教える単元がまだありません。requires に足すか、教える単元を前に作ってください。`,
          );
      }
    }

    // 7. Level: an intro unit requires only what intro units teach or introduce.
    if (u.level === "intro") {
      for (const id of requires) {
        const from = [...(teachers.get(id) ?? []), ...(introducers.get(id) ?? [])];
        if (from.some((v) => v.level === "intro")) continue;
        if (from.length)
          r.failures.push(`入門の単元の requires の ${label(id)} は、入門の単元で教える概念にしてください。`);
      }
    }

    // 8. choice_concepts: concepts of this unit, a choice that exists, every wrong choice covered.
    const all = new Set([...requires, ...own]);
    for (const cc of u.choice_concepts ?? []) {
      const items = stepItems(u.sections[STEP_SECTION[cc.step]]);
      if (cc.choice >= items.length)
        r.failures.push(
          `choice_concepts の ${STEP_LABEL[cc.step]} ${cc.choice} 番は、選択肢（${items.length} 個、0 から数える）の外です。`,
        );
      for (const id of cc.concepts)
        if (!all.has(id))
          r.failures.push(
            `choice_concepts の ${label(id)} が、この単元の requires・teaches・introduces・deepens にありません。`,
          );
    }
    for (const p of u.probes ?? []) {
      for (const id of p.concepts)
        if (!all.has(id))
          r.warnings.push(
            `probes の ${label(id)} が、この単元の requires・teaches・introduces・deepens にありません。`,
          );
    }
    const checkItems = stepItems(u.sections.確認);
    const missing = checkItems
      .map((it, i) => ({ it, i }))
      .filter(
        ({ it, i }) => !it.marked && !u.choice_concepts?.some((cc) => cc.step === "check" && cc.choice === i),
      )
      .map(({ i }) => i);
    if (checkItems.length && missing.length)
      r.warnings.push(
        `確認の誤答の選択肢 ${missing.join("・")} 番（0 から数える）に choice_concepts がありません。`,
      );

    // 9. Intro units: every concept they teach or introduce has a primer file.
    if (u.level === "intro") {
      for (const id of [...(u.teaches ?? []), ...(u.introduces ?? [])]) {
        const c = byId.get(id);
        if (c && !c.primer)
          r.failures.push(
            `入門の単元が教える ${label(id)} に primer がありません。concepts.json に書いてください。`,
          );
      }
    }
  }

  // A primer named in concepts.json must exist.
  for (const c of concepts) {
    if (c.primer && !primers.has(c.primer))
      out.failures.push(`${label(c.id)} の primer（content/${c.primer}）がありません。`);
  }
  return out;
}

function unitConceptFields(u: Unit): Record<string, readonly string[]> {
  return {
    teaches: u.teaches ?? [],
    introduces: u.introduces ?? [],
    deepens: u.deepens ?? [],
    requires: u.requires ?? [],
    probes: (u.probes ?? []).flatMap((p) => p.concepts),
    choice_concepts: (u.choice_concepts ?? []).flatMap((c) => c.concepts),
  };
}

/** Units without any concept field (u0, the sample) are not checked. */
function hasConceptFields(u: Unit): boolean {
  return (
    u.level !== undefined ||
    Object.values(unitConceptFields(u)).some((ids) => ids.length > 0) ||
    (u.required && u.theme > 0)
  );
}

function unitsHaving(id: string, ...maps: Map<string, Unit[]>[]): string {
  return [...new Set(maps.flatMap((m) => (m.get(id) ?? []).map((u) => u.id)))].join("・");
}

/** One cycle of `needs` as a list of ids (first id repeated at the end), or null. */
export function findCycle(concepts: readonly Pick<Concept, "id" | "needs">[]): string[] | null {
  const needs = new Map(concepts.map((c) => [c.id, c.needs]));
  const state = new Map<string, "open" | "done">();
  const stack: string[] = [];
  const visit = (id: string): string[] | null => {
    const s = state.get(id);
    if (s === "done") return null;
    if (s === "open") return [...stack.slice(stack.indexOf(id)), id];
    state.set(id, "open");
    stack.push(id);
    for (const n of needs.get(id) ?? []) {
      const c = visit(n);
      if (c) return c;
    }
    stack.pop();
    state.set(id, "done");
    return null;
  };
  for (const c of concepts) {
    const found = visit(c.id);
    if (found) return found;
  }
  return null;
}
