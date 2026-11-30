import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { findTerm } from "../../../core/glossary";
import { busyWari } from "../../../engine";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import {
  AFTER_WARI,
  BEFORE_WARI,
  CAUSE_ORDER,
  INCIDENT_DONE,
  INCIDENT_VARIANTS,
  INCIDENTS,
  incidentFeedback,
  incidentProgress,
  incidentSheetStage,
  incidentSheetTouch,
  incidentVars,
  SCENE_POINTS,
  SCENE_SECONDS,
  STOP_ORDER,
} from "./incident-variants";
import {
  cardOf,
  SERVICE_CARDS,
  SORT_DONE,
  SORT_VARIANTS,
  sortFeedback,
  sortProgress,
  sortSheetStage,
  sortSheetTouch,
  sortVars,
} from "./sort-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Theme 8 units 8-1 (incident) and 8-3 (sort). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  { id: "8-1", sim: "incident", variants: INCIDENT_VARIANTS, vars: (v: unknown) => incidentVars(v as never) },
  { id: "8-3", sim: "sort", variants: SORT_VARIANTS, vars: (v: unknown) => sortVars(v as never) },
] as const;

/** Words that let a learner spot the wrong claim without understanding it. */
const ABSOLUTE = [
  "すべて",
  "全て",
  "必ず",
  "ゼロ",
  "だけ",
  "どれも",
  "絶対",
  "常に",
  "一切",
  "決して",
  ...ABSOLUTE_NEGATIVES,
];

describe.each(UNITS)("theme-8 unit $id", ({ id, sim, variants, vars }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);

  it("is a theme-8 unit with its view registered and one holdout", () => {
    expect(unit.theme).toBe(8);
    expect(unit.sim).toBe(sim);
    expect(getUnitView(sim)?.sheetTouch).toBeDefined();
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("offers わからない in the 予想; the title, goal and can_do do not give its answer", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    for (const v of variants) {
      const answer = fill(c.predict.options.find((o) => o.correct)?.text ?? "", vars(v));
      expect(answer).not.toBe("");
      for (const text of [unit.title, unit.goal, unit.can_do]) expect(text, `${v.id}`).not.toContain(answer);
    }
  });

  it("has a 確認 whose wrong claim has no absolute words, and a correct claim that has one", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
    const right = c.check.statements.filter((s) => !s.correct);
    expect(right.some((s) => ABSOLUTE.some((w) => s.text.includes(w)))).toBe(true);
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(c.check.question).toContain(`誤っている${unit.claim_noun}はどれでしょう？`);
    expect(c.check.undecidable).toBeDefined();
    for (const t of [c.check.asked, c.check.fix, c.check.explain, ...c.check.statements.map((s) => s.text)])
      expect(t).not.toMatch(/\{\w+\}/);
  });

  it("asks for the term first, names it after the pick, and shows the word on 触る first (L-013)", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.question).not.toContain(c.term.word);
    expect(c.term.name).toBe(`これを${c.term.word}と呼びます。`);
    expect(id === "8-1" ? INCIDENT_DONE : SORT_DONE).toContain(c.term.word);
  });

  it("gives the sheet the 予想 and 確認 stage figures, with the premises of the question (L-053)", () => {
    const view = getUnitView(sim);
    expect(view?.sheetStage?.(unit, [], "predict")).toMatch(/^画面の図/);
    expect(view?.sheetStage?.(unit, [], "check")).toMatch(/^画面の図/);
  });

  it("fills every placeholder for every version", () => {
    for (const v of variants)
      for (const t of [c.predict.question, c.predict.answer, ...c.predict.options.map((o) => o.text)])
        expect(fill(t, vars(v))).not.toMatch(/\{\w+\}/);
  });
});

describe("8-1 incident", () => {
  it("asks a share between 1 割 and 10 割 in every version, from the engine", () => {
    for (const v of INCIDENT_VARIANTS) {
      const wari = busyWari(v.n, v.i, v.t);
      expect(wari).toBeGreaterThan(1);
      expect(wari).toBeLessThan(10);
      expect(incidentVars(v).wari).toBe(String(wari));
      expect(incidentVars(v).answer?.startsWith(`${wari}割です。`)).toBe(true);
    }
    // The two learning versions ask different numbers.
    expect(
      new Set(INCIDENT_VARIANTS.filter((v) => !v.holdout).map((v) => busyWari(v.n, v.i, v.t))).size,
    ).toBe(2);
  });

  it("states the same numbers in the scene and the 確認 (40 points, 0.05 s, 60 s → 2 s)", () => {
    const c = parseDrillContent(read("8-1").sections);
    expect(BEFORE_WARI).toBe(0.3);
    expect(AFTER_WARI).toBe(10);
    expect(c.check.explain).toContain(`${SCENE_SECONDS} 秒`);
    expect(c.check.explain).toContain(`${SCENE_POINTS}点`);
    expect(c.check.explain).toContain(`約 ${BEFORE_WARI}割`);
    expect(c.check.explain).toContain(`${AFTER_WARI}割を使い切り`);
    expect(c.check.asked).toContain(`${SCENE_POINTS}点`);
  });

  it("joins each scene to its cause, then to how to stop it, counting only the asked phase", () => {
    const p = incidentProgress([
      { action: "stop", scene: "load", pick: "load" }, // cause not picked yet: ignored
      { action: "cause", scene: "bcast", pick: "bcast" }, // not this scene: ignored
      { action: "cause", scene: "load", pick: "write" },
      { action: "cause", scene: "load", pick: "load" },
      { action: "stop", scene: "load", pick: "bogus" },
    ]);
    expect(p.causes).toEqual(["load"]);
    expect(p.stopped).toEqual([]);
    expect(p.phase).toBe("stop");
    expect(p.last?.right).toBe(true);
    const all = incidentProgress(
      INCIDENTS.flatMap((c) => [
        { action: "cause", scene: c.key, pick: c.key },
        { action: "stop", scene: c.key, pick: c.key },
      ]),
    );
    expect(all.done).toBe(true);
  });

  it("does not put a scene's answer first in both lists", () => {
    expect(CAUSE_ORDER[0]).not.toBe(INCIDENTS[0]?.key);
    expect(STOP_ORDER[0]).not.toBe(INCIDENTS[0]?.key);
    // Every scene's answer plus one choice that fits no scene, so the last card is not found by elimination.
    const keys = [...INCIDENTS.map((c) => c.key), "other"].sort();
    expect([...CAUSE_ORDER].sort()).toEqual(keys);
    expect([...STOP_ORDER].sort()).toEqual(keys);
  });

  it("never answers with 必ず or 絶対", () => {
    for (const scene of INCIDENTS)
      for (const right of [true, false])
        for (const phase of ["cause", "stop"] as const)
          expect(incidentFeedback({ scene, phase, right, pick: "write" })).not.toMatch(/必ず|絶対/);
  });

  it("puts the texts shown after a right pick under 「選んだあとに出る文」 in the sheet", () => {
    const text = incidentSheetTouch();
    const cut = text.indexOf("選んだあとに出る文");
    expect(cut).toBeGreaterThan(0);
    for (const c of INCIDENTS) {
      expect(text.indexOf(c.scene)).toBeLessThan(cut);
      expect(text.indexOf(c.causeNote)).toBeGreaterThan(cut);
      expect(text.indexOf(c.stopNote)).toBeGreaterThan(cut);
    }
  });
});

describe("8-3 sort", () => {
  it("sorts by what the standard says, with the read/write function code 23 on the write side", () => {
    const side = Object.fromEntries(SERVICE_CARDS.map((c) => [c.key, c.side]));
    expect(side).toEqual({
      mb03: "read",
      snmpget: "read",
      uaread: "read",
      bacread: "read",
      mb23: "write",
      mb22: "write",
      snmpset: "write",
      uacall: "write",
      uaadd: "write",
    });
    expect(cardOf("mb23").name).toContain("Read/Write");
    expect(cardOf("mb23").source).toContain("§6.17");
    expect(cardOf("uacall").source).toContain("§5.12.2");
    expect(cardOf("snmpset").source).toBe("RFC 3416 §4.2.5");
  });

  it("cites only the sections that were read, and no section for BACnet", () => {
    const read = new Set(["§6.3", "§6.16", "§6.17", "§4.2.1", "§4.2.5", "§5.8", "§5.11.2", "§5.12.2"]);
    for (const c of SERVICE_CARDS) {
      const sections = c.source.match(/§[\d.]+/g) ?? [];
      if (c.proto === "BACnet") expect(sections).toEqual([]);
      else {
        expect(sections.length, c.key).toBe(1);
        for (const s of sections) expect(read.has(s), `${c.key} ${s}`).toBe(true);
      }
    }
  });

  it("asks the 予想 about a read service in one learning version, so the title does not give the answer", () => {
    const learning = SORT_VARIANTS.filter((v) => !v.holdout);
    expect(new Set(learning.map((v) => cardOf(v.card).side))).toEqual(new Set(["read", "write"]));
    for (const v of SORT_VARIANTS) {
      const vars = sortVars(v);
      const changes = cardOf(v.card).side === "write";
      expect(vars.right).toBe(changes ? "変えることがある" : "変えない（読むだけ）");
      expect(vars.wrong).not.toBe(vars.right);
      expect(vars.answer?.startsWith(changes ? "変えることがあります。" : "変えません。")).toBe(true);
    }
    expect(sortVars(SORT_VARIANTS[0] as never).service).toBe("OPC UA の Call");
  });

  it("keeps 4 read cards and 8–9 cards in all, with function code 23 and Call among the writes", () => {
    expect(SERVICE_CARDS.length).toBeGreaterThanOrEqual(8);
    expect(SERVICE_CARDS.length).toBeLessThanOrEqual(9);
    expect(SERVICE_CARDS.filter((c) => c.side === "read")).toHaveLength(4);
    expect(SERVICE_CARDS.map((c) => c.key)).toEqual(
      expect.arrayContaining(["mb23", "uacall", "mb22", "uaadd"]),
    );
  });

  it("counts only a pick for the card being asked", () => {
    const first = SERVICE_CARDS[0];
    const second = SERVICE_CARDS[1];
    const p = sortProgress([
      { action: "sort", card: second?.key, pick: second?.side }, // not this card: ignored
      { action: "sort", card: first?.key, pick: "write" },
      { action: "sort", card: first?.key, pick: "read" },
      { action: "sort", card: second?.key, pick: "bogus" },
    ]);
    expect(p.sorted).toEqual([first?.key]);
    expect(p.current?.key).toBe(second?.key);
    expect(sortProgress(SERVICE_CARDS.map((c) => ({ action: "sort", card: c.key, pick: c.side }))).done).toBe(
      true,
    );
  });

  it("does not tell the side in a wrong-pick reply, and gives what the card does after a right one", () => {
    const wrong = new Set(SERVICE_CARDS.map((card) => sortFeedback({ card, right: false })));
    expect(wrong.size).toBe(1);
    for (const card of SERVICE_CARDS) {
      const fb = sortFeedback({ card, right: false });
      expect(fb).not.toContain(card.note);
      expect(fb).toContain("選び直し");
      expect(sortFeedback({ card, right: true })).toContain(card.does);
    }
  });

  it("puts the texts shown after a right pick under 「選んだあとに出る文」 in the sheet", () => {
    const text = sortSheetTouch();
    const cut = text.indexOf("選んだあとに出る文");
    expect(cut).toBeGreaterThan(0);
    for (const c of SERVICE_CARDS) {
      expect(text.indexOf(`${c.proto} の ${c.name}`)).toBeLessThan(cut);
      // What the card does is shown only after a pick (L-056).
      expect(text.indexOf(c.does)).toBeGreaterThan(cut);
      expect(text.lastIndexOf(c.note)).toBeGreaterThan(cut);
    }
  });
});

describe("stage figures as text", () => {
  it("8-1 names the seconds per question, the interval and the count of the version", () => {
    const v = INCIDENT_VARIANTS[0];
    if (!v) throw new Error("no variant");
    const t = incidentSheetStage(v, "predict");
    expect(t).toContain(`1回 ${v.t}秒`);
    expect(t).toContain(`${v.i}秒ごとに${v.n}回`);
    for (const c of INCIDENTS) expect(incidentSheetStage(v, "check")).toContain(c.label);
  });

  it("8-3 names the asked service and the counts of each side", () => {
    const v = SORT_VARIANTS[0];
    if (!v) throw new Error("no variant");
    expect(sortSheetStage(v, "predict")).toContain(`${cardOf(v.card).proto} の ${cardOf(v.card).name}`);
    expect(sortSheetStage(v, "check")).toContain("読む: 4枚");
    expect(sortSheetStage(v, "check")).toContain("書く・相手を動かす: 5枚");
  });
});
