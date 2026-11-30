import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONCEPTS_PATH, checkUnits } from "./checks";
import { checkConcepts } from "./concept-checks";
import type { Concept } from "./concepts";
import type { Unit } from "./schema";

/* Curriculum 0-3 段階0: the concept checks, on a small made-up course. */

const C = (id: string, needs: string[] = [], primer = true): Concept => ({
  id,
  name: id,
  short: `${id}です。`,
  needs,
  aliases: { site: [] },
  ...(primer ? { primer: `concept-primers/${id}.md` } : {}),
});

const CONCEPTS = [C("A-BASE"), C("A-NEXT", ["A-BASE"]), C("A-TOP", ["A-NEXT"]), C("A-FAR", [], false)];
const PRIMERS = new Set(CONCEPTS.flatMap((c) => (c.primer ? [c.primer] : [])));

const CHECK = "問い\n\n- 一つ目\n- [x] 二つ目\n- 誤りはない";

function unit(id: string, fields: Partial<Unit>): Unit {
  return {
    id,
    theme: Number(id.split("-")[0]),
    title: id,
    minutes: 5,
    required: true,
    term_id: "T1-X-01",
    sim: "placeholder",
    form: "U1",
    review_q: ["q"],
    claim_noun: "説明",
    goal: "g",
    can_do: "c",
    claims: [{ kind: "spec", source: "s", excerpt: "e" }],
    content_ver: 1,
    hidden: false,
    level: "basic",
    choice_concepts: [
      {
        step: "check",
        choice: 0,
        concepts: [...(fields.teaches ?? []), ...(fields.requires ?? [])].slice(0, 1),
      },
      {
        step: "check",
        choice: 2,
        concepts: [...(fields.teaches ?? []), ...(fields.requires ?? [])].slice(0, 1),
      },
    ].filter((c) => c.concepts.length > 0) as Unit["choice_concepts"],
    sections: { 問い: "問い", 触る: "触る", 確認: CHECK, 用語: "用語" },
    path: `${id}.md`,
    ...fields,
  };
}

const run = (units: Unit[], concepts = CONCEPTS, primers = PRIMERS) =>
  checkConcepts(units, concepts, primers);
const failuresOf = (r: ReturnType<typeof run>, id: string) => r.units.get(id)?.failures ?? [];
const warningsOf = (r: ReturnType<typeof run>, id: string) => r.units.get(id)?.warnings ?? [];

const GOOD = [
  unit("1-1", { level: "intro", teaches: ["A-BASE"] }),
  unit("1-2", { level: "intro", teaches: ["A-NEXT"], requires: ["A-BASE"] }),
  unit("2-1", { teaches: ["A-TOP"], requires: ["A-NEXT"] }),
];

describe("concept checks", () => {
  it("a well-formed course passes", () => {
    const r = run(GOOD);
    expect(r.failures).toEqual([]);
    for (const u of GOOD) expect(failuresOf(r, u.id), u.id).toEqual([]);
  });

  it("1. an unknown concept id fails", () => {
    const r = run([unit("1-1", { level: "intro", teaches: ["A-BASE"], requires: ["A-NOPE"] })]);
    expect(failuresOf(r, "1-1").join()).toMatch(/requires の A-NOPE が content\/concepts.json にありません/);
    const r2 = run(GOOD, [...CONCEPTS, C("A-X", ["A-NOPE"])]);
    expect(r2.failures.join()).toMatch(/A-X.*needs にある A-NOPE/);
  });

  it("2. a cycle in needs fails", () => {
    const r = run(GOOD, [
      C("A-BASE", ["A-TOP"]),
      C("A-NEXT", ["A-BASE"]),
      C("A-TOP", ["A-NEXT"]),
      C("A-FAR"),
    ]);
    expect(r.failures.join()).toMatch(/needs が輪になっています/);
  });

  it("3. two units teaching one concept fail; an untaught concept is one warning", () => {
    const r = run([...GOOD, unit("2-2", { teaches: ["A-TOP"], requires: ["A-NEXT"] })]);
    expect(r.failures.join()).toMatch(/A-TOP.*を teaches に持つ単元が 2-1・2-2/);
    expect(run(GOOD).warnings.join()).toMatch(/まだどの単元の teaches にもない概念が 1 個.*A-FAR/);
  });

  it("4. requires overlapping teaches fails", () => {
    const r = run([
      GOOD[0] as Unit,
      unit("1-2", { level: "intro", teaches: ["A-NEXT"], requires: ["A-NEXT"] }),
    ]);
    expect(failuresOf(r, "1-2").join()).toMatch(/requires と teaches・introduces・deepens の両方/);
  });

  it("5. requiring a concept taught by a later unit fails; one no unit teaches yet warns", () => {
    const later = run([
      unit("1-1", { level: "intro", teaches: ["A-BASE"], requires: ["A-NEXT"] }),
      unit("1-2", { level: "intro", teaches: ["A-NEXT"], requires: ["A-BASE"] }),
    ]);
    expect(failuresOf(later, "1-1").join()).toMatch(
      /A-NEXT.*を教える単元（1-2）が、コースの順でこの単元より後ろ/,
    );
    const missing = run([unit("2-1", { teaches: ["A-BASE"], requires: ["A-FAR"] })]);
    expect(failuresOf(missing, "2-1")).toEqual([]);
    expect(warningsOf(missing, "2-1").join()).toMatch(/A-FAR.*を教える単元がまだありません/);
  });

  it("5. a deep unit may require what any required unit teaches, even a later one", () => {
    const r = run([
      unit("1-1", { level: "deep", required: false, teaches: ["A-FAR"], requires: ["A-BASE"] }),
      unit("1-2", { level: "intro", teaches: ["A-BASE"] }),
    ]);
    expect(failuresOf(r, "1-1")).toEqual([]);
  });

  it("6. a taught concept whose needs come from nowhere before fails", () => {
    const r = run([
      unit("1-1", { level: "intro", teaches: ["A-NEXT"] }),
      unit("1-2", { level: "intro", teaches: ["A-BASE"] }),
    ]);
    expect(failuresOf(r, "1-1").join()).toMatch(/A-NEXT.*の前提 A-BASE.*requires に足してください/);
  });

  it("7. an intro unit requiring what only a basic unit teaches fails", () => {
    const r = run([
      unit("1-1", { level: "basic", teaches: ["A-BASE"] }),
      unit("1-2", { level: "intro", teaches: ["A-NEXT"], requires: ["A-BASE"] }),
    ]);
    expect(failuresOf(r, "1-2").join()).toMatch(/入門の単元の requires の A-BASE/);
  });

  it("8. choice_concepts: outside the unit's concepts or the choices fails; a wrong choice without one warns", () => {
    const r = run([
      GOOD[0] as Unit,
      unit("1-2", {
        level: "intro",
        teaches: ["A-NEXT"],
        requires: ["A-BASE"],
        choice_concepts: [
          { step: "check", choice: 0, concepts: ["A-TOP"] },
          { step: "check", choice: 7, concepts: ["A-NEXT"] },
        ],
      }),
    ]);
    const f = failuresOf(r, "1-2").join("\n");
    expect(f).toMatch(
      /choice_concepts の A-TOP.*この単元の requires・teaches・introduces・deepens にありません/,
    );
    expect(f).toMatch(/確認 7 番は、選択肢（3 個、0 から数える）の外/);
    expect(warningsOf(r, "1-2").join()).toMatch(/確認の誤答の選択肢 2 番.*choice_concepts がありません/);
  });

  it("9. an intro unit teaching a concept without a primer fails; a missing primer file fails", () => {
    const r = run([unit("1-1", { level: "intro", teaches: ["A-FAR"] })]);
    expect(failuresOf(r, "1-1").join()).toMatch(/入門の単元が教える A-FAR.*primer がありません/);
    const r2 = run(GOOD, CONCEPTS, new Set());
    expect(r2.failures.join()).toMatch(/primer（content\/concept-primers\/A-BASE.md）がありません/);
  });
});

describe("the real content", () => {
  it("passes the concept checks with no failure", () => {
    const dir = new URL("../../content/units/", import.meta.url);
    const files = readdirSync(dir)
      .filter((n) => n.endsWith(".md"))
      .map((n) => ({ path: n, source: readFileSync(new URL(n, dir), "utf8") }));
    const concepts: unknown = JSON.parse(
      readFileSync(new URL("../../content/concepts.json", import.meta.url), "utf8"),
    );
    const primers = new Set(
      readdirSync(new URL("../../content/concept-primers/", import.meta.url)).map(
        (n) => `concept-primers/${n}`,
      ),
    );
    const results = checkUnits(files, { concepts, primers });
    expect(results.find((r) => r.path === CONCEPTS_PATH)).toBeDefined();
    expect(results.flatMap((r) => r.failures.map((f) => `${r.path}: ${f}`))).toEqual([]);
  });

  it("every course unit has the concept fields filled", () => {
    const dir = new URL("../../content/units/", import.meta.url);
    for (const n of readdirSync(dir)) {
      const src = readFileSync(new URL(n, dir), "utf8");
      if (/^hidden: true$/m.test(src)) continue;
      for (const key of ["level", "teaches", "requires", "probes", "choice_concepts", "mentor_note"])
        expect(src, `${n} ${key}`).toMatch(new RegExp(`^${key}: `, "m"));
    }
  });
});
