import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { findTerm } from "../../../core/glossary";
import { createLogStore } from "../../../core/log";
import { currentStep, isInProgress } from "../../../core/progress/unit-step";
import { WORD_ORDERS } from "../../../engine";
import { fill, parseWordorderContent, splitMarks } from "./wordorder-content";
import { canLeaveTouch, nextOrder, wordorderState } from "./wordorder-state";
import { HOLDOUT_VARIANTS, LEARNING_VARIANTS, VARIANTS, variantForAttempt } from "./wordorder-variants";

const src = readFileSync(new URL("../../../../content/units/4-4.md", import.meta.url), "utf8");

function store() {
  let t = Date.UTC(2026, 10, 30);
  let n = 0;
  return createLogStore({
    storage: null,
    now: () => {
      t += 1000;
      return new Date(t);
    },
    randomId: () => `e${++n}`,
  });
}

describe("4-4 content", () => {
  const unit = parseUnit("4-4.md", src);

  it("passes the schema and uses the wordorder view", () => {
    expect(unit.id).toBe("4-4");
    expect(unit.theme).toBe(4);
    expect(unit.content_ver).toBe(3);
    expect(unit.sim).toBe("wordorder");
    expect(unit.term_id).toBe("T4-WORDORDER-01");
    expect(unit.claim_noun).toBe("説明");
    expect(unit.required).toBe(true);
  });

  it("has every part the view needs", () => {
    const c = parseWordorderContent(unit.sections);
    expect(c.predict.options).toHaveLength(3);
    expect(c.predict.options.filter((o) => o.correct)).toHaveLength(1);
    expect(c.check.statements).toHaveLength(3);
    // The answer here is a whole answer: the word order cannot be decided from the AI answer alone.
    expect(c.check.statements.some((x) => x.correct)).toBe(false);
    expect(c.check.whole.find((x) => x.correct)?.text).toBe("この情報では決められない");
    expect(c.check.question).toContain("誤っている説明はどれでしょう？");
    expect(splitMarks(c.check.fix).filter((_, i) => i % 2)).toHaveLength(2);
    // TermPicker: 3 words, one of them the glossary word.
    expect(c.term.choices).toHaveLength(3);
    expect(c.term.word).toBe(findTerm(unit.term_id)?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.question).not.toContain(c.term.word);
    expect(c.term.name).toMatch(new RegExp(`^.*${c.term.word}.*と呼びます。$`));
    expect(c.term.canDo).toContain("誤りを指摘できます");
  });

  it("does not hard-code computed numbers in the text", () => {
    // Values that depend on the version come from {value} / {measured}.
    for (const s of Object.values(unit.sections)) {
      expect(s).not.toMatch(/2\.3[56]e-41|23\.4℃/);
    }
    expect(fill("{value}℃ / {measured}℃", { value: "23.5", measured: "23.4" })).toBe("23.5℃ / 23.4℃");
  });

  it("avoids words the wording rules forbid", () => {
    for (const s of Object.values(unit.sections)) {
      expect(s).not.toMatch(/ユニット|旅|この単元|誤っている(行|文)/);
    }
  });
});

describe("4-4 versions", () => {
  it("has the base version, at least 2 replacements and a holdout", () => {
    expect(LEARNING_VARIANTS.length).toBeGreaterThanOrEqual(3);
    expect(HOLDOUT_VARIANTS.length).toBeGreaterThanOrEqual(1);
    expect(new Set(VARIANTS.map((v) => v.id)).size).toBe(VARIANTS.length);
    expect(variantForAttempt(1).cloud).toBe("23.5");
  });

  for (const v of VARIANTS) {
    it(`${v.id}: only the device's order matches the thermometer`, () => {
      const matching = WORD_ORDERS.filter((o) => v.decode(o).matches);
      expect(matching).toEqual([v.deviceOrder]);
      expect(v.decode(v.startOrder).matches).toBe(false);
      expect(Number(v.cloud)).toBeCloseTo(v.value, 4);
    });
  }

  it("the base version uses the 23.5 registers from the test vectors", () => {
    expect(variantForAttempt(1).registers).toEqual([0x41bc, 0x0000]);
    expect(variantForAttempt(1).decode("CDAB").text).toBe("2.36e-41");
  });

  it("later attempts rotate through the learning versions, never the holdout", () => {
    const ids = [1, 2, 3, 4, 5, 6].map((n) => variantForAttempt(n).id);
    expect(ids.some((id) => HOLDOUT_VARIANTS.some((h) => h.id === id))).toBe(false);
    expect(ids[1]).not.toBe(ids[0]);
  });
});

describe("4-4 state from events", () => {
  it("walks the four steps and resumes on the same step", () => {
    const s = store();
    const u = "4-4";
    s.append({ type: "unit_started", unit_id: u });
    s.append({ type: "step_entered", unit_id: u, payload: { step: 1 } });
    expect(currentStep(s.all(), u)).toBe(1);
    expect(wordorderState(s.all(), u).prediction).toBeNull();

    s.append({ type: "prediction", unit_id: u, payload: { choice: "1", sure: true, correct: true } });
    s.append({ type: "step_entered", unit_id: u, payload: { step: 2 } });
    let st = wordorderState(s.all(), u);
    expect(st.prediction).toEqual({ choice: 1, sure: true });
    expect(st.order).toBe("CDAB");
    expect(canLeaveTouch(st)).toBe(false);

    s.append({ type: "sim_action", unit_id: u, payload: { action: "order", order: "BADC" } });
    st = wordorderState(s.all(), u);
    expect(st.seen).toEqual(["CDAB", "BADC"]);
    expect(canLeaveTouch(st)).toBe(false);
    s.append({ type: "sim_action", unit_id: u, payload: { action: "order", order: "ABCD" } });
    expect(canLeaveTouch(wordorderState(s.all(), u))).toBe(true);
    expect(currentStep(s.all(), u)).toBe(2);

    s.append({ type: "step_entered", unit_id: u, payload: { step: 3 } });
    s.append({ type: "check_answer", unit_id: u, payload: { answer: "statement-0", correct: false } });
    st = wordorderState(s.all(), u);
    expect(st.fixed).toBe(false);
    expect(st.checkedOk).toEqual([0]);
    s.append({
      type: "check_answer",
      unit_id: u,
      payload: { answer: "statement-1", correct: true, fixed: true },
    });
    expect(wordorderState(s.all(), u).fixed).toBe(true);

    s.append({ type: "step_entered", unit_id: u, payload: { step: 4 } });
    expect(currentStep(s.all(), u)).toBe(4);
    s.append({ type: "term_added", unit_id: u, payload: { term_id: "T4-WORDORDER-01", mode: "chip" } });
    expect(wordorderState(s.all(), u).termAdded).toBe(true);

    s.append({ type: "unit_completed", unit_id: u, payload: { next_preview_unit: "4-5" } });
    expect(isInProgress(s.all(), u)).toBe(false);
    expect(currentStep(s.all(), u)).toBe(1);
  });

  it("trying all four orders also opens 「次へ」", () => {
    const s = store();
    s.append({ type: "unit_started", unit_id: "4-4" });
    s.append({ type: "unit_completed", unit_id: "4-4" });
    s.append({ type: "unit_started", unit_id: "4-4" });
    const st0 = wordorderState(s.all(), "4-4");
    expect(st0.attempt).toBe(2);
    expect(st0.variant.id).toBe(variantForAttempt(2).id);
    // Visit every order except the matching one: 3 seen, still not allowed.
    for (const order of WORD_ORDERS.filter((x) => x !== st0.variant.deviceOrder)) {
      s.append({ type: "sim_action", unit_id: "4-4", payload: { action: "order", order } });
    }
    const st = wordorderState(s.all(), "4-4");
    expect(st.found).toBe(false);
    expect(st.seen).toHaveLength(3);
    expect(canLeaveTouch(st)).toBe(false);
    s.append({
      type: "sim_action",
      unit_id: "4-4",
      payload: { action: "order", order: st0.variant.deviceOrder },
    });
    expect(canLeaveTouch(wordorderState(s.all(), "4-4"))).toBe(true);
  });

  it("a new attempt starts fresh", () => {
    const s = store();
    s.append({ type: "unit_started", unit_id: "4-4" });
    s.append({ type: "prediction", unit_id: "4-4", payload: { choice: "0", sure: false } });
    s.append({ type: "unit_completed", unit_id: "4-4" });
    s.append({ type: "unit_started", unit_id: "4-4" });
    expect(wordorderState(s.all(), "4-4").prediction).toBeNull();
  });

  it("nextOrder wraps around both ways", () => {
    expect(nextOrder("ABCD", -1)).toBe("DCBA");
    expect(nextOrder("DCBA", 1)).toBe("ABCD");
  });
});
