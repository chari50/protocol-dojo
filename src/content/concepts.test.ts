import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findCycle } from "./concept-checks";
import {
  type Concept,
  checkChoiceIndex,
  choiceConcepts,
  concepts,
  courseOrder,
  findConcept,
  markTerms,
  parseConcepts,
  parsePrimer,
  stepItems,
  teachingUnit,
} from "./concepts";
import { units } from "./load";

const ROOT = new URL("../../content/", import.meta.url);

describe("content/concepts.json", () => {
  it("parses, and every concept of curriculum B-2 is there once", () => {
    const raw: unknown = JSON.parse(readFileSync(new URL("concepts.json", ROOT), "utf8"));
    const list = parseConcepts(raw);
    expect(list.length).toBe(82);
    expect(new Set(list.map((c) => c.id)).size).toBe(list.length);
  });

  it("needs has no cycle", () => {
    expect(findCycle(concepts)).toBeNull();
  });

  it("every primer it names is a file, and every primer file is named", () => {
    const files = new Set(readdirSync(new URL("concept-primers/", ROOT)).map((n) => `concept-primers/${n}`));
    const named = new Set(concepts.flatMap((c) => (c.primer ? [c.primer] : [])));
    expect([...named].filter((p) => !files.has(p))).toEqual([]);
    expect([...files].filter((p) => !named.has(p))).toEqual([]);
  });

  it("every primer has a picture and a note", () => {
    for (const c of concepts) {
      if (!c.primer) continue;
      const p = parsePrimer(readFileSync(new URL(c.primer, ROOT), "utf8"));
      expect(p.figure?.lines.length, c.id).toBeGreaterThan(0);
      expect(p.figure?.label, c.id).not.toBe("");
      expect(p.note, c.id).not.toBe("");
    }
  });

  it("every concept a unit requires has a primer (the cards at the unit entrances)", () => {
    const required = new Set(units.flatMap((u) => u.requires ?? []));
    expect([...required].filter((id) => !findConcept(id)?.primer)).toEqual([]);
  });

  it("a short sentence is written in です・ます", () => {
    for (const c of concepts) expect(c.short, c.id).toMatch(/(です|ます|ません)(（[^）]*）)?。$/);
  });

  it("rejects an unknown field and a bad id", () => {
    expect(() =>
      parseConcepts([{ id: "x", name: "a", short: "b", needs: [], aliases: { site: [] } }]),
    ).toThrow(/id は NUM-REG の形/);
    expect(() =>
      parseConcepts([{ id: "A-B", name: "a", short: "b", needs: [], aliases: { site: [] }, extra: 1 }]),
    ).toThrow();
  });
});

describe("findCycle", () => {
  it("finds a loop of needs", () => {
    expect(
      findCycle([
        { id: "A-A", needs: ["A-B"] },
        { id: "A-B", needs: ["A-C"] },
        { id: "A-C", needs: ["A-A"] },
      ]),
    ).toEqual(["A-A", "A-B", "A-C", "A-A"]);
    expect(findCycle([{ id: "A-A", needs: [] }])).toBeNull();
  });
});

describe("parsePrimer", () => {
  it("reads the picture with its label, and the note without comments", () => {
    const p = parsePrimer("<!-- note -->\n\n```fig 2つの箱\n[A]\n[B]\n```\n\n1文目です。\n2文目です。\n");
    expect(p).toEqual({
      figure: { label: "2つの箱", lines: ["[A]", "[B]"] },
      note: "1文目です。2文目です。",
    });
    expect(parsePrimer("文だけです。")).toEqual({ note: "文だけです。" });
  });
});

describe("markTerms", () => {
  const table: Record<string, Pick<Concept, "id" | "match">> = {
    "N-A": { id: "N-A", match: ["放送", "ブロードキャスト"] },
    "N-B": { id: "N-B", match: ["機器"] },
  };
  const find = (id: string) => table[id] as Concept | undefined;

  it("marks the first word of each concept once, and keeps the text", () => {
    const parts = markTerms("放送は機器に届きます。放送と機器。", ["N-A", "N-B"], find);
    expect(parts).toEqual([
      { text: "放送", concept: "N-A" },
      { text: "は" },
      { text: "機器", concept: "N-B" },
      { text: "に届きます。放送と機器。" },
    ]);
    expect(parts.map((p) => p.text).join("")).toBe("放送は機器に届きます。放送と機器。");
  });

  it("marks nothing for concepts the unit does not require", () => {
    expect(markTerms("放送です。", [], find)).toEqual([{ text: "放送です。" }]);
  });

  it("with the real concepts: 1-9's question dots 放送 (NET-BCAST)", () => {
    const u = units.find((x) => x.id === "1-9");
    const q = u?.sections.問い.split("\n")[0] ?? "";
    expect(markTerms(q, u?.requires ?? []).find((p) => p.concept)).toEqual({
      text: "放送",
      concept: "NET-BCAST",
    });
  });
});

describe("choices", () => {
  const unit = {
    sections: {
      問い: "",
      触る: "",
      用語: "",
      確認: "問い\n\n- 一つ目\n- [x] 二つ目\n- 三つ目\n- 誤りはない\n- この情報では決められない\n\n> 解説: …",
    },
    choice_concepts: [{ step: "check" as const, choice: 3, concepts: ["X-A"] }],
  };

  it("stepItems lists the items in file order with the [x] mark", () => {
    expect(stepItems(unit.sections.確認).map((i) => i.marked)).toEqual([false, true, false, false, false]);
  });

  it("checkChoiceIndex reads choice_index, or the older answer field", () => {
    expect(checkChoiceIndex(unit, { choice_index: 2 })).toBe(2);
    expect(checkChoiceIndex(unit, { answer: "statement-0" })).toBe(0);
    expect(checkChoiceIndex(unit, { answer: "statement-2" })).toBe(2);
    expect(checkChoiceIndex(unit, { answer: "none" })).toBe(3);
    expect(checkChoiceIndex(unit, { answer: "undecidable" })).toBe(4);
    expect(checkChoiceIndex(unit, { answer: "missing" })).toBeNull();
    expect(checkChoiceIndex(unit, { choice_index: 9 })).toBeNull();
    expect(checkChoiceIndex(unit, {})).toBeNull();
  });

  it("choiceConcepts returns the concepts of a choice", () => {
    expect(choiceConcepts(unit, "check", 3)).toEqual(["X-A"]);
    expect(choiceConcepts(unit, "check", 0)).toEqual([]);
  });
});

describe("course order and the teaching unit", () => {
  it("courseOrder is theme, then number, without hidden units", () => {
    const ids = courseOrder(units).map((u) => u.id);
    expect(ids).not.toContain("u0");
    expect(ids).not.toContain("sample");
    expect(ids.indexOf("1-9")).toBeLessThan(ids.indexOf("2-1"));
    expect(ids.indexOf("2-3")).toBeLessThan(ids.indexOf("4-4"));
  });

  it("teachingUnit: teaches first, then introduces; undefined while no unit has it", () => {
    expect(teachingUnit("ADDR-BACDEV", units)?.id).toBe("1-7");
    expect(teachingUnit("ADDR-WHOIS", units)?.id).toBe("3-6"); // taught by 3-6 (1-9 introduces it)
    expect(teachingUnit("NO-SUCH-CONCEPT", units)).toBeUndefined();
  });

  /*
   * Every unit and every wrong 確認 choice (curriculum 0-3 テスト, the 段階1 part):
   * the unit a 前提カード names for the choice's concept is the unit itself or an earlier
   * one, and it really has the concept in teaches or introduces. (Going back from a
   * choice, backtrackTarget, is 段階2 and not built yet.)
   */
  it("no wrong choice points at a concept taught only by a later unit", () => {
    const order = courseOrder(units).map((u) => u.id);
    for (const u of courseOrder(units)) {
      const items = stepItems(u.sections.確認);
      items.forEach((it, i) => {
        if (it.marked) return;
        for (const id of choiceConcepts(u, "check", i)) {
          const t = teachingUnit(id, units);
          if (!t) continue;
          expect(order.indexOf(t.id), `${u.id} choice ${i} ${id}`).toBeLessThanOrEqual(order.indexOf(u.id));
          expect([...(t.teaches ?? []), ...(t.introduces ?? [])]).toContain(id);
        }
      });
    }
  });
});
