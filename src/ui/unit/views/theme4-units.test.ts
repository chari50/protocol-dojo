import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { unitRank } from "../../../content/concepts";
import { units as allUnits } from "../../../content/load";
import { findTerm } from "../../../core/glossary";
import { backtrackTarget } from "../../../core/progress/backtrack";
import { engineeringValue, matchingScales, sameAsRaw, stateText } from "../../../engine";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import { MBTABLE_VARIANTS } from "./mbtable-variants";
import {
  CHECK_VARIANT as RAW_CHECK,
  RAW_DONE,
  RAW_VARIANTS,
  RAW_WORDS,
  rawFeedback,
  rawJson,
  rawProgress,
  rawSheetTouch,
  rawVars,
} from "./rawvalue-variants";
import {
  checkRows,
  CHECK_VARIANT as SCALE_CHECK,
  SCALE_VARIANTS,
  scaleFeedback,
  scaleProgress,
  scaleSheetTouch,
  scaleVars,
} from "./scalefind-variants";
import {
  ASK_CARDS,
  checkCards,
  meaning,
  STATE_CARDS,
  STATE_VARIANTS,
  sentValue,
  stateFeedback,
  stateProgress,
  stateSheetTouch,
  stateVars,
  tableText,
} from "./stateval-variants";
import { fill } from "./wordorder-content";
import "./index";

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  { id: "4-1", sim: "rawvalue", variants: RAW_VARIANTS, vars: (v: unknown) => rawVars(v as never) },
  { id: "4-2", sim: "scalefind", variants: SCALE_VARIANTS, vars: (v: unknown) => scaleVars(v as never) },
  { id: "4-3", sim: "stateval", variants: STATE_VARIANTS, vars: (v: unknown) => stateVars(v as never) },
] as const;

const ABSOLUTE = [
  "すべて",
  "全て",
  "必ず",
  "ゼロ",
  "だけ",
  "どれも",
  "どの機器でも",
  "絶対",
  "常に",
  "一切",
  "決して",
  ...ABSOLUTE_NEGATIVES,
];

describe.each(UNITS)("theme-4 unit $id", ({ id, sim, variants, vars }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);

  it("is a required basic theme-4 unit with its view registered", () => {
    expect(unit.theme).toBe(4);
    expect(unit.level).toBe("basic");
    expect(unit.required).toBe(true);
    expect(getUnitView(sim)).toBeDefined();
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("has a 予想 whose answer differs between the learning versions (L-057), not given by title/goal", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    const right = c.predict.options.find((o) => o.correct)?.text ?? "";
    const answers = new Set(variants.map((v) => fill(right, vars(v))));
    expect(answers.size).toBeGreaterThan(1);
    for (const a of answers)
      for (const text of [unit.title, unit.goal, unit.can_do]) expect(text).not.toContain(a);
  });

  it("has a 確認 whose wrong claim has one error and no absolute words; a correct claim has one", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
    expect(c.check.statements.some((s) => !s.correct && ABSOLUTE.some((w) => s.text.includes(w)))).toBe(true);
    // 「〜ので、」 is not on the answer alone (L-054).
    const reason = (t: string) => /ので、/.test(t);
    if (wrong && reason(wrong.text))
      expect(c.check.statements.filter((s) => reason(s.text)).length).toBeGreaterThan(1);
    expect(c.check.statements.filter((s) => !s.correct).some((s) => reason(s.text))).toBe(true);
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(c.check.undecidable).toMatch(/^実は、この情報で決められます。/);
  });

  it("asks for the term first; the term's word is on the 触る screen before, not next to its definition", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).not.toContain(c.term.word);
    const v = variants[0];
    if (!v) throw new Error("no variant");
    const sheet = getUnitView(sim)?.sheetTouch?.(unit, []) ?? "";
    expect(sheet).toContain(c.term.word);
  });

  it("fills every placeholder for every version", () => {
    const texts = [
      c.predict.question,
      c.predict.answer,
      c.touch.instruction,
      ...c.predict.options.map((o) => o.text),
    ];
    for (const v of variants) for (const t of texts) expect(fill(t, vars(v))).not.toMatch(/\{\w+\}/);
    for (const t of [c.check.asked, c.check.fix, c.check.explain, ...c.check.statements.map((s) => s.text)])
      expect(t).not.toMatch(/\{\w+\}/);
  });

  it("points every wrong 確認 choice at a concept whose back link is earlier, or at the unit's own concept", () => {
    const own = new Set([...(unit.teaches ?? []), ...(unit.deepens ?? [])]);
    for (const cc of unit.choice_concepts ?? []) {
      if (cc.step !== "check") continue;
      for (const concept of cc.concepts) {
        const to = backtrackTarget(concept, unit.id, allUnits);
        if (to === null) expect(own.has(concept), `${id} ${concept}`).toBe(true);
        else expect(unitRank(to), `${id} → ${to}`).toBeLessThan(unitRank(unit.id));
      }
    }
  });

  it("puts the sentences shown after a pick under their heading in the sheet (L-115)", () => {
    const sheet = getUnitView(sim)?.sheetTouch?.(unit, []) ?? "";
    const head =
      sheet.indexOf("選んだあとに出る文") >= 0
        ? sheet.indexOf("選んだあとに出る文")
        : sheet.indexOf("押したあとに出る文");
    expect(head).toBeGreaterThan(0);
    expect(sheet.indexOf("そうです。")).toBeGreaterThan(head);
  });
});

describe("4-1 rawvalue", () => {
  it("asks about a scaled point in one version and a ×1 point in another", () => {
    const same = RAW_VARIANTS.filter((v) => !v.holdout).map((v) => {
      const p = v.points.find((x) => x.key === v.ask);
      if (!p) throw new Error(v.id);
      return sameAsRaw(p.raw, p.scale, p.offset);
    });
    expect(same).toContain(true);
    expect(same).toContain(false);
  });

  it("does the points in order; the point with an offset is never last (L-043)", () => {
    for (const v of RAW_VARIANTS) {
      expect(v.points.at(-1)?.offset).toBe(0);
      expect(v.points.some((p) => p.offset !== 0)).toBe(true);
      for (const p of v.points) {
        expect(p.choices).toContain(p.value);
        expect(p.choices).toHaveLength(3);
      }
      const picks = v.points.map((p) => ({ action: "value", point: p.key, pick: p.value }));
      expect(rawProgress(v, [{ action: "value", point: v.points[1]?.key, pick: 1 }, ...picks]).finished).toBe(
        true,
      );
      expect(rawProgress(v, [{ action: "value", point: "x", pick: "a" }]).done).toEqual([]);
    }
  });

  it("shows raw next to value in the payload; the product sends value only", () => {
    const v = RAW_VARIANTS[0];
    const p = v?.points[1];
    if (!v || !p) throw new Error("no variant");
    expect(JSON.parse(rawJson(v, p))).toMatchObject({ raw: 582, value: 8.2 });
    expect(RAW_DONE).toContain("raw の欄がなく");
    expect(rawFeedback({ point: p, pick: engineeringValue(p.raw, p.scale), right: false })).toContain(
      "足す数",
    );
    expect(RAW_WORDS.map(([w]) => w).join()).not.toContain("工学値");
  });

  it("asks the 確認 about the numbers on its stage (L-021)", () => {
    const c = parseDrillContent(read("4-1").sections).check;
    for (const p of RAW_CHECK.points) {
      expect(c.asked).toContain(String(p.raw));
      expect(c.asked).toContain(p.name);
    }
    expect(c.statements.map((s) => s.text).join()).toContain(String(engineeringValue(582, 0.1, -50)));
  });

  it("writes the 触る sheet from the screen's functions", () => {
    const v = RAW_VARIANTS[0];
    if (!v) throw new Error("no variant");
    const sheet = rawSheetTouch(v);
    for (const p of v.points) expect(sheet).toContain(p.choices.join("・"));
  });
});

describe("4-2 scalefind", () => {
  it("each point agrees with the meter at exactly one scale; ×1 on a float32 point", () => {
    for (const v of SCALE_VARIANTS)
      for (const c of v.cards) {
        expect(matchingScales(c.read, c.meter, c.tolerance)).toEqual([c.right]);
        if (c.kind === "float") expect(c.right).toBe(1);
      }
  });

  it("has more cards than answers, and the float32 card is not last (L-043)", () => {
    for (const v of SCALE_VARIANTS) {
      expect(v.cards.length).toBeGreaterThan(new Set(v.cards.map((c) => c.right)).size);
      expect(v.cards.at(-1)?.kind).toBe("int");
      expect(v.cards.some((c) => c.kind === "float")).toBe(true);
    }
  });

  it("counts a card only when the agreeing scale is tried on it", () => {
    const v = SCALE_VARIANTS[0];
    if (!v) throw new Error("no variant");
    const first = v.cards[0];
    if (!first) throw new Error("no card");
    expect(scaleProgress(v, [{ action: "scale", card: first.key, scale: 1 }]).done).toEqual([]);
    const all = v.cards.map((c) => ({ action: "scale", card: c.key, scale: c.right }));
    expect(scaleProgress(v, all).finished).toBe(true);
    const fl = v.cards.find((c) => c.kind === "float");
    if (!fl) throw new Error("no float");
    expect(scaleFeedback({ card: fl, scale: 1, right: true })).toContain(`${engineeringValue(fl.read, 0.1)}`);
  });

  it("asks the 確認 about R-3's two points as on its stage", () => {
    const c = parseDrillContent(read("4-2").sections).check;
    expect(SCALE_CHECK.device).toBe("冷凍機 R-3");
    for (const { card } of checkRows()) {
      expect(c.asked).toContain(String(card.read));
      expect(c.asked).toContain(`${card.meter}${card.unitLabel}`);
    }
    expect(c.statements.find((s) => s.correct)?.text).toContain(String(engineeringValue(7.2, 0.1)));
  });

  it("writes the 触る sheet with every card", () => {
    const v = SCALE_VARIANTS[0];
    if (!v) throw new Error("no variant");
    for (const c of v.cards) expect(scaleSheetTouch(v)).toContain(c.name);
  });
});

describe("4-3 stateval", () => {
  it("keeps 3-2's assignments for the same device and point (L-035)", () => {
    for (const c of [...STATE_CARDS, ...ASK_CARDS]) {
      for (const t of MBTABLE_VARIANTS.filter((x) => x.device === c.device)) {
        const p = t.points.find((x) => x.name === c.name);
        if (!p) continue;
        expect(p.table, `${c.device} ${c.name}`).toBe(c.how);
        expect(p.number).toBe(c.number);
        expect(p.states?.join()).toBe([0, 1].map((n) => c.table[n]).join());
      }
    }
  });

  it("shows the same number meaning different states on different devices", () => {
    const ones = STATE_CARDS.filter((c) => c.how !== "multistate" && c.value === 1).map(meaning);
    expect(new Set(ones).size).toBeGreaterThan(1);
    const twos = STATE_CARDS.filter((c) => c.how === "multistate" && c.value === 2).map(meaning);
    expect(new Set(twos).size).toBe(2);
  });

  it("sends a Modbus bit as a bool and a mode as its number", () => {
    for (const c of STATE_CARDS) {
      const sent = sentValue(c);
      if (c.how === "multistate") expect(sent).toBe(c.value);
      else expect(sent).toBe(c.value === 1);
      expect(stateFeedback({ card: c, pick: meaning(c), right: true })).toContain(JSON.stringify(sent));
    }
  });

  it("does the cards in order; the 予想's points are not in the deck", () => {
    const all = STATE_CARDS.map((c) => ({ action: "state", card: c.key, pick: meaning(c) }));
    expect(stateProgress(all).finished).toBe(true);
    expect(stateProgress([{ action: "state", card: STATE_CARDS[0]?.key, pick: "嘘" }]).last).toBeNull();
    for (const v of STATE_VARIANTS) expect(STATE_CARDS.map((c) => c.key)).not.toContain(v.ask);
  });

  it("asks the 確認 with the tables on its stage", () => {
    const c = parseDrillContent(read("4-3").sections).check;
    for (const card of checkCards()) expect(c.asked).toContain(tableText(card.table));
    const wrong = c.statements.find((s) => s.correct)?.text ?? "";
    const ol = checkCards()[1];
    if (!ol) throw new Error("no card");
    expect(wrong).toContain(ol.device.split(" ")[1] ?? "");
    expect(stateText(ol.table, 1)).toBe("正常");
  });

  it("writes the 触る sheet with every card", () => {
    for (const c of STATE_CARDS) expect(stateSheetTouch()).toContain(c.name);
  });
});
