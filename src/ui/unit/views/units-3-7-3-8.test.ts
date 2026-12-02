import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES, checkTermInConcepts } from "../../../content/checks";
import { concepts } from "../../../content/concepts";
import { findTerm, glossary } from "../../../core/glossary";
import {
  getWord,
  nodesByBrowseName,
  nodesByDisplayName,
  oidText,
  parseOid,
  productAcceptsNodeId,
  UA_TABLE_BEFORE,
  UA_TREE,
  UPS1_AGENT,
  upsObject,
} from "../../../engine";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import {
  OID_DONE,
  TASK_GOAL as OID_GOAL,
  TASKS as OID_TASKS,
  OID_VARIANTS,
  OID_WORDS,
  oidSheetStage,
  oidSheetTouch,
  oidSim,
  taskText as oidTaskText,
  oidVars,
  outcomeOf,
  UPTIME_OID,
} from "./oidtree-variants";
import {
  AHU1_RA,
  AHU4_RA,
  FIELD,
  UA_DONE,
  TASKS as UA_TASKS,
  UA_VARIANTS,
  UA_WORDS,
  uaSheetStage,
  uaSheetTouch,
  uaSim,
  taskText as uaTaskText,
  uaVars,
  variantIndex,
} from "./uanames-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 3-7 (uanames) and 3-8 (oidtree). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "3-7",
    sim: "uanames",
    variants: UA_VARIANTS,
    vars: (v: unknown) => uaVars(v as never),
    done: UA_DONE,
    /** The term's word: kept off the whole 触る screen and its parts (L-055・L-166・L-296). */
    parts: ["NodeId", "ノード"],
  },
  {
    id: "3-8",
    sim: "oidtree",
    variants: OID_VARIANTS,
    vars: (v: unknown) => oidVars(v as never),
    done: OID_DONE,
    parts: ["MIB", "mib-2", "upsMIB"],
  },
] as const;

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
const REASONS = ["ので、", "よう、", "ように、", "ため、"];
const conceptsText = readFileSync(new URL("../../../../content/concepts.json", import.meta.url), "utf8");

describe.each(UNITS)("unit $id", ({ id, sim, variants, vars, done, parts }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);
  const touch = getUnitView(sim)?.sheetTouch?.(unit, []) ?? "";

  it("is a required practice unit with its view, the sheet texts and one holdout", () => {
    expect(unit.sim).toBe(sim);
    expect(unit.level).toBe("practice");
    expect(unit.required).toBe(true);
    const view = getUnitView(sim);
    expect(view?.sheetStage?.(unit, [], "predict")).toMatch(/^画面の図/);
    expect(view?.sheetStage?.(unit, [], "check")).toMatch(/^画面の図/);
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("asks a 予想 whose answer differs between the learning versions, and not in the title or goal", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    const answers = variants.map((v) => fill(c.predict.options.find((o) => o.correct)?.text ?? "", vars(v)));
    const learning = variants.map((v, i) => (v.holdout ? null : answers[i])).filter((a) => a !== null);
    expect(new Set(learning).size).toBe(learning.length);
    for (const a of answers)
      for (const text of [unit.title, unit.goal, unit.can_do]) expect(text).not.toContain(a);
    for (const v of variants) {
      const opts = c.predict.options.map((o) => fill(o.text, vars(v)));
      expect(new Set(opts).size).toBe(opts.length);
      for (const o of opts) expect(o).not.toMatch(/\{\w+\}/);
      expect([...fill(c.predict.question, vars(v))].length).toBeLessThanOrEqual(40);
      expect(fill(c.predict.answer, vars(v))).not.toMatch(/\{\w+\}/);
    }
  });

  it("has a 確認 whose wrong claim has no absolute words or lone reason, a correct claim with one, and both whole answers", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
    const right = c.check.statements.filter((s) => !s.correct);
    expect(right.some((s) => ABSOLUTE.some((w) => s.text.includes(w)))).toBe(true);
    for (const r of REASONS)
      if (wrong?.text.includes(r)) expect(right.some((s) => s.text.includes(r), r)).toBe(true);
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(c.check.question).toContain(`誤っている${unit.claim_noun}はどれでしょう？`);
    expect(c.check.undecidable).toMatch(/^実は、この情報で決められます。/);
  });

  it("names the term after the pick, uses the word once in the 確認, and never on 触る (L-055・L-151・L-166)", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.name).toBe(`これを${c.term.word}と呼びます。`);
    expect(touch).not.toBe("");
    for (const w of parts) {
      expect(touch, w).not.toContain(w);
      expect(done, w).not.toContain(w);
      expect(c.term.question, w).not.toContain(w);
      expect(unit.title).not.toContain(w);
      expect(unit.goal).not.toContain(w);
      expect(unit.can_do).not.toContain(w);
      expect(c.touch.instruction).not.toContain(w);
      expect(unit.sections.問い).not.toContain(w);
      for (const v of variants) for (const x of Object.values(vars(v))) expect(x, w).not.toContain(w);
      for (const s of c.check.statements) expect(s.text).not.toContain(w);
      expect(c.check.fix).not.toContain(w);
    }
    const check = unit.sections.確認 ?? "";
    expect(check.split(c.term.word).length - 1).toBe(1);
    // L-187: the 確認's question is read before the 用語 pick, so the word is only in the 解説.
    expect(c.check.asked).not.toContain(c.term.word);
    expect(c.check.explain).toContain(c.term.word);
    expect(check).not.toMatch(new RegExp(`${c.term.word}[）)]`));
    expect(check).not.toMatch(new RegExp(`[（(]${c.term.word}`));
    // The stages never show the word either (the 確認's figure is above the question).
    for (const v of variants)
      for (const step of ["predict", "check"] as const) {
        const fig = sim === "uanames" ? uaSheetStage(v as never, step) : oidSheetStage(v as never, step);
        expect(fig).not.toContain(c.term.word);
      }
    // L-157: distractors are no glossary word, not defined on screen, not in concepts.json, and
    // one is used in the 確認 without being defined.
    const wrongs = c.term.choices.filter((x) => x !== c.term.word);
    for (const d of wrongs) {
      expect(
        glossary.map((e) => e.word.ja),
        d,
      ).not.toContain(d);
      expect(touch, d).not.toContain(d);
      expect(done, d).not.toContain(d);
      expect(conceptsText, d).not.toContain(d);
    }
    // #48: every distractor is used exactly once before the 用語 step (予想の答え or 確認).
    const before = `${fill(c.predict.answer, vars(variants[0]))}\n${unit.sections.確認}`;
    for (const d of wrongs) expect(before.split(d).length - 1, d).toBe(1);
    expect(wrongs.some((d) => `${c.check.asked}\n${c.check.explain}`.includes(d))).toBe(true);
    // L-315: the 前提カード・戻るカード of this unit's concepts never show the word.
    const primers = new Map(
      concepts.flatMap((x) =>
        x.primer
          ? [
              [
                x.primer,
                readFileSync(new URL(`../../../../content/${x.primer}`, import.meta.url), "utf8"),
              ] as const,
            ]
          : [],
      ),
    );
    expect(checkTermInConcepts(unit, concepts, primers)).toEqual([]);
    // The concept this unit teaches is not offered on its 戻るカード (L-238), but later units' cards
    // show it; its name and short still do not name the word.
    const taught = concepts.find((x) => x.id === unit.teaches?.[0]);
    expect(taught?.name).not.toContain(c.term.word);
    expect(taught?.short).not.toContain(c.term.word);
  });

  it("has no number followed by 件 or 日 in the title, goal or can_do (L-094), and says 返事 nowhere (L-044)", () => {
    for (const t of [unit.title, unit.goal, unit.can_do]) expect(t).not.toMatch(/\d+\s*[件日]/);
    const all = [...Object.values(unit.sections), done, touch].join("\n");
    expect(all).not.toContain("返事");
    expect(unit.mentor_note?.length ?? 0).toBeLessThanOrEqual(200);
  });
});

describe("3-7 uanames", () => {
  const unit = read("3-7");
  const c = parseDrillContent(unit.sections);

  it("takes the 予想 answer from the engine: the index follows the URI", () => {
    expect(UA_VARIANTS.map(variantIndex)).toEqual([4, 5, 6]);
    for (const v of UA_VARIANTS) {
      const x = uaVars(v);
      expect(x.w1).toBe(`ns=${UA_TABLE_BEFORE.indexOf("urn:dojo:bldg-a")}`);
      expect(x.w2).toBe(`ns=${variantIndex(v) + 1}`);
      expect(x.answer?.startsWith(`${x.right} です。`)).toBe(true);
      // The figure lists the namespaces with no numbers (the learner counts the position).
      const fig = uaSheetStage(v, "predict");
      expect(fig).not.toContain(x.right ?? "");
      expect(fig).toContain(v.after.join(" ／ "));
    }
    // The near miss of 3-7-a is the answer of 3-7-b.
    const [a, b] = UA_VARIANTS.map(uaVars);
    expect(a?.w2).toBe(b?.right);
  });

  it("shows two points with the same DisplayName and BrowseName, and a different id", () => {
    expect(nodesByDisplayName(UA_TREE, "還気温度", "ja")).toHaveLength(2);
    expect(nodesByBrowseName(UA_TREE, AHU1_RA.browseName)).toHaveLength(2);
    expect(AHU1_RA.nodeId).not.toBe(AHU4_RA.nodeId);
    expect(nodesByDisplayName(UA_TREE, "還気温度", "en")).toHaveLength(0);
    expect(UA_DONE).toContain("2つ");
  });

  it("marks a task done only in the state it asks for", () => {
    expect(uaSim([]).done).toEqual([]);
    expect(uaSim([{ action: "locale", locale: "en" }]).done).toEqual([]);
    // The language task asks for AHU-1's point kept open (its name changes with the language).
    expect(
      uaSim([
        { action: "open", node: AHU4_RA.nodeId },
        { action: "locale", locale: "en" },
      ]).done,
    ).toEqual(["ahu4"]);
    const all = [
      { action: "open", node: AHU1_RA.nodeId },
      { action: "open", node: AHU4_RA.nodeId },
      { action: "open", node: AHU1_RA.nodeId },
      { action: "locale", locale: "en" },
    ];
    expect(uaSim(all).done).toEqual([...UA_TASKS]);
    expect(uaSim([{ action: "open", node: "ns=9;s=x" }]).open).toBe(UA_TREE.nodeId);
    expect(uaTaskText("ahu4").done).toContain(AHU4_RA.nodeId);
  });

  it("asks the 確認 about the product's node_id, which 触る never names (L-117)", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("DisplayName");
    expect(wrong).toContain("node_id");
    const touch = uaSheetTouch();
    expect(touch).not.toContain("node_id");
    expect(touch).not.toContain("points.csv");
    expect(productAcceptsNodeId("還気温度")).toBe(false);
    expect(productAcceptsNodeId(AHU1_RA.nodeId)).toBe(true);
    expect(productAcceptsNodeId("nsu=urn:dojo:bldg-a;s=AHU-1.RA-T")).toBe(false);
    expect(c.check.asked).toContain(AHU1_RA.nodeId);
    expect(FIELD.id).not.toMatch(/Id|ID/);
    // The term question's example is not the one the 確認 shows (L-187).
    expect(c.term.question).not.toContain(AHU1_RA.nodeId);
    expect(c.term.question).toContain(AHU4_RA.nodeId);
    // P2 (L-301): no option rests on the product's format, which the unit never shows.
    for (const s of c.check.statements) expect(s.text).not.toContain("nsu=");
  });

  it("keeps the words before the notes on the touch sheet", () => {
    const sheet = uaSheetTouch();
    const cut = sheet.indexOf("ためしたあとに出る文");
    for (const k of UA_TASKS) expect(sheet.indexOf(uaTaskText(k).done)).toBeGreaterThan(cut);
    for (const [w] of UA_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});

describe("3-8 oidtree", () => {
  const unit = read("3-8");
  const c = parseDrillContent(unit.sections);

  it("takes the 予想 answer from the engine: the row index, not .0 nor counted from 0", () => {
    expect(OID_VARIANTS.map((v) => oidVars(v).right)).toEqual([".3", ".2", ".2"]);
    // The holdout's whole OID is not one the 確認 shows (#48: it must stay unseen).
    const check = unit.sections.確認 ?? "";
    for (const v of OID_VARIANTS.filter((x) => x.holdout)) {
      const whole = `${oidText(upsObject(v.column).oid)}${oidVars(v).right}`;
      expect(check, v.id).not.toMatch(new RegExp(`${whole.replace(/\./g, "\\.")}(?![.\\d])`));
    }
    for (const v of OID_VARIANTS) {
      const x = oidVars(v);
      expect(x.w1).toBe(".0");
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
      expect(x.answer?.startsWith(`${x.right} です。`)).toBe(true);
      // The figure gives the column's number and the rows, not the instance OID.
      const fig = oidSheetStage(v, "predict");
      expect(fig).toContain("1.3.6.1.2.1.33.1.4.4.1.");
      expect(fig).not.toMatch(/1\.3\.6\.1\.2\.1\.33\.1\.4\.4\.1\.\d\.\d/);
    }
  });

  it("answers Get as RFC 3416 §4.2.1 in each task", () => {
    expect(outcomeOf(OID_GOAL.scalar.pick, OID_GOAL.scalar.suffix)).toEqual({ kind: "value", value: 24 });
    expect(outcomeOf(OID_GOAL.row.pick, OID_GOAL.row.suffix)).toEqual({ kind: "value", value: 201 });
    expect(outcomeOf(OID_GOAL.row0.pick, OID_GOAL.row0.suffix).kind).toBe("noSuchInstance");
    expect(outcomeOf(OID_GOAL.branch.pick, OID_GOAL.branch.suffix).kind).toBe("noSuchObject");
    expect(oidSim([]).done).toEqual([]);
    const all = OID_TASKS.flatMap((k) => [
      { action: "pick", key: OID_GOAL[k].pick },
      { action: "suffix", suffix: OID_GOAL[k].suffix },
      { action: "get" },
    ]);
    expect(oidSim(all).done).toEqual([...OID_TASKS]);
    // Picking without a Get does nothing.
    expect(oidSim(all.filter((a) => a.action !== "get")).done).toEqual([]);
  });

  it("asks the 確認 about sysUpTime, which 触る never shows (L-117), with the engine's answer", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain(UPTIME_OID);
    expect(oidSheetTouch()).not.toContain("sysUpTime");
    expect(oidSheetTouch()).not.toContain("upsOutputNumLines");
    // Every OID in an option is built from a number the question gives (L-301).
    for (const s of c.check.statements)
      for (const oid of s.text.match(/1(?:\.\d+){5,}/g) ?? [])
        expect(c.check.asked, oid).toContain(oid.replace(/\.\d+$/, ""));
    expect(getWord(UPS1_AGENT, parseOid("1.3.6.1.2.1.33.1.4.4.1.4.1"))).toBe("3100");
    expect(getWord(UPS1_AGENT, parseOid("1.3.6.1.2.1.33.1.4.4"))).toBe("noSuchObject");
    expect(getWord(UPS1_AGENT, parseOid("1.3.6.1.2.1.33.1.4.4.1"))).toBe("noSuchObject");
    expect(getWord(UPS1_AGENT, parseOid(UPTIME_OID))).toBe("noSuchInstance");
    expect(getWord(UPS1_AGENT, parseOid(`${UPTIME_OID}.0`))).toBe("8640000");
    expect(c.check.explain).toContain("noSuchInstance");
    expect(c.check.fix).toContain(`${UPTIME_OID}.0`);
  });

  it("keeps the words before the notes on the touch sheet", () => {
    const sheet = oidSheetTouch();
    const cut = sheet.indexOf("ためしたあとに出る文");
    for (const k of OID_TASKS) expect(sheet.indexOf(oidTaskText(k).done)).toBeGreaterThan(cut);
    for (const [w] of OID_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});
