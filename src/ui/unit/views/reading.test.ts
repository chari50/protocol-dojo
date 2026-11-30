import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { findTerm } from "../../../core/glossary";
import { createLogStore } from "../../../core/log";
import { covSends, questionInterval } from "../../../engine";
import { COV_CASES, COV_VARIANTS, runCov } from "./cov";
import { POLLING_INTERVALS, POLLING_VARIANTS, runPolling, startInterval } from "./polling";
import { parseReadingContent } from "./reading-content";
import { readingState, stepKnob, variantForAttempt } from "./reading-state";
import { runTrap, TRAP_POLLS, TRAP_VARIANTS } from "./trap";
import { splitMarks } from "./wordorder-content";

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  { id: "2-1", sim: "polling", term: "T2-POLLING-01", variants: POLLING_VARIANTS },
  { id: "2-2", sim: "cov", term: "T2-COV-01", variants: COV_VARIANTS },
  { id: "2-3", sim: "trap", term: "T2-TRAP-01", variants: TRAP_VARIANTS },
] as const;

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

describe.each(UNITS)("$id content", ({ id, sim, term, variants }) => {
  const unit = read(id);
  const c = parseReadingContent(unit.sections);

  it("passes the schema with goal, can_do and claim_noun, and uses its view", () => {
    expect(unit.theme).toBe(2);
    expect(unit.sim).toBe(sim);
    expect(unit.term_id).toBe(term);
    expect(unit.goal.length).toBeGreaterThan(0);
    expect(unit.can_do).toContain("誤りを指摘できます");
    expect(["説明", "設計"]).toContain(unit.claim_noun);
    expect(unit.claims.length).toBeGreaterThanOrEqual(2);
  });

  it("has every part the view needs", () => {
    expect(c.predict.options).toHaveLength(3);
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    expect(c.check.statements.length).toBeGreaterThanOrEqual(3);
    expect(c.check.statements.length).toBeLessThanOrEqual(4);
    // whole answers (誤りはない・この情報では決められない) sit below the AI answer
    expect(c.check.whole.length).toBeGreaterThanOrEqual(1);
    expect([...c.check.statements, ...c.check.whole].filter((x) => x.correct)).toHaveLength(1);
    expect(c.check.question).toContain(`誤っている${unit.claim_noun}はどれでしょう？`);
    expect(splitMarks(c.check.fix).filter((_, i) => i % 2).length).toBeGreaterThanOrEqual(1);
    expect(c.term.canDo).toMatch(/^これで、AIが.+ときに、誤りを指摘できます。$/);
  });

  it("offers the glossary's own word among 3 choices", () => {
    const entry = findTerm(term);
    expect(entry).toBeDefined();
    expect(c.term.word).toBe(entry?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.question).not.toContain(c.term.word);
    expect(c.term.name).toMatch(new RegExp(`^.*${c.term.word}.*と呼びます。$`));
    expect(new Set(c.term.choices).size).toBe(3);
  });

  it("declares the same versions as the view, with one holdout", () => {
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(unit.variants?.filter((v) => v.holdout === true).map((v) => v.id)).toEqual(
      variants.filter((v) => v.holdout).map((v) => v.id),
    );
  });

  it("shares the review axis and names its protocol; 確認 has no placeholders (review shows it as-is)", () => {
    const fm = unit as unknown as Record<string, unknown>;
    if ("axis" in fm) expect(fm.axis).toBe("missed-change");
    expect(unit.sections.確認).not.toMatch(/\{\w+\}/);
    expect(readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8")).toMatch(
      /\naxis: missed-change\nprotocol: (modbus|bacnet|snmp)\n/,
    );
  });

  it("avoids words the wording rules forbid", () => {
    for (const s of Object.values(unit.sections)) {
      expect(s).not.toMatch(/ユニット|旅|この単元|誤っている(行|文)/);
    }
  });
});

describe("2-1 polling versions", () => {
  it("each version misses the peak at the longest interval and catches it at the shortest", () => {
    for (const v of POLLING_VARIANTS) {
      expect(runPolling(v, Math.max(...POLLING_INTERVALS)).peakSeen).toBe(false);
      expect(runPolling(v, Math.min(...POLLING_INTERVALS)).peakSeen).toBe(true);
    }
  });
  it("version a misses it at the start interval (60 s), as the question suggests", () => {
    const a = POLLING_VARIANTS[0];
    if (!a) throw new Error("no version");
    expect(runPolling(a, 60).peakSeen).toBe(false);
    expect(runPolling(a, 30).peakSeen).toBe(true);
    expect(runPolling(a, 60).reads).toBe(18000);
    expect(startInterval(a)).toBe(60);
  });
  it("the question's {interval} is always longer than its {peak}, and misses the peak", () => {
    for (const v of POLLING_VARIANTS) {
      const n = startInterval(v);
      expect(n, v.id).toBeGreaterThan(v.peak.length);
      expect(runPolling(v, n).peakSeen, v.id).toBe(false);
    }
  });
  it("the engine refuses a version no interval can ask about (no pair with interval ≤ peak)", () => {
    const signal = {
      seed: 1,
      duration: 600,
      base: 23.5,
      wobble: 0,
      peak: { start: 0, length: 600, rise: 2 },
    };
    expect(() => questionInterval({ signal, firstRead: 7 }, POLLING_INTERVALS)).toThrow(RangeError);
    // an interval equal to the peak is never chosen, even when it would miss it
    const short = { ...signal, peak: { start: 200, length: 30, rise: 2 } };
    expect(questionInterval({ signal: short, firstRead: 7 }, [30, 60, 120])).toBeGreaterThan(30);
  });
});

describe("2-2 COV versions", () => {
  it("each version has the three changes to guess: under the increment, over it, after expiry", () => {
    for (const v of COV_VARIANTS) {
      const cases = COV_CASES.map((k) => runCov(v, k).at);
      expect(
        cases.map((c) => c.why),
        v.id,
      ).toEqual(["small", "over", "expired"]);
      expect(cases.map((c) => c.sent)).toEqual([false, true, false]);
      const [small, over, expired] = cases;
      expect(Math.abs(small?.delta ?? 9)).toBeLessThan(v.increment);
      expect(Math.abs(over?.delta ?? 0)).toBeGreaterThanOrEqual(v.increment);
      expect(Math.abs(expired?.delta ?? 0)).toBeGreaterThanOrEqual(v.increment);
      expect(expired?.t).toBeGreaterThanOrEqual(v.lifetime);
      // the device sent nothing after the lifetime, and the gap stays
      const r = runCov(v, 0);
      expect(r.notifications.every((n) => n.t < v.lifetime)).toBe(true);
      expect(r.gapAfterExpiry).toBeGreaterThanOrEqual(v.increment);
    }
  });
  it("a change is sent when it reaches the increment, either way", () => {
    expect(covSends(0.3, 0.5)).toBe(false);
    expect(covSends(-0.5, 0.5)).toBe(true);
    expect(covSends(0.5, 0.5)).toBe(true);
  });
});

describe("2-3 Trap versions", () => {
  it("each version loses exactly one trap; no polling never notices it, 60 s polling does", () => {
    for (const v of TRAP_VARIANTS) {
      expect(runTrap(v, 0).lostCount).toBe(1);
      expect(runTrap(v, 0).notices[0]?.delay).toBeNull();
      const fast = runTrap(v, Math.min(...TRAP_POLLS.filter((n) => n > 0)));
      expect(fast.notices[0]?.delay).not.toBeNull();
    }
  });
});

describe("reading state", () => {
  const cfg = {
    variants: POLLING_VARIANTS,
    options: POLLING_INTERVALS,
    start: () => 60,
    termId: "T2-POLLING-01",
  };

  it("follows knob, prediction and check events since the unit was last started", () => {
    const s = store();
    s.append({ type: "unit_started", unit_id: "2-1" });
    s.append({ type: "prediction", unit_id: "2-1", payload: { choice: "1", sure: true } });
    s.append({ type: "sim_action", unit_id: "2-1", payload: { action: "knob", value: 30 } });
    s.append({ type: "sim_action", unit_id: "2-1", payload: { action: "knob", value: 999 } });
    s.append({ type: "sim_action", unit_id: "2-1", payload: { action: "knob", value: "10" } });
    s.append({ type: "check_answer", unit_id: "2-1", payload: { answer: "statement-0", correct: false } });
    s.append({ type: "check_answer", unit_id: "2-1", payload: { answer: { x: 1 }, correct: false } });
    let st = readingState(s.all(), "2-1", cfg);
    expect(st.variant.id).toBe("2-1-a");
    expect(st.prediction).toEqual({ choice: 1, sure: true });
    expect(st.knob).toBe(30);
    expect(st.seen).toEqual([60, 30]);
    expect(st.checkedOk).toEqual([0]);
    expect(st.wrongAnswers).toBe(2);
    expect(st.fixed).toBe(false);

    s.append({ type: "unit_completed", unit_id: "2-1" });
    s.append({ type: "unit_started", unit_id: "2-1" });
    st = readingState(s.all(), "2-1", cfg);
    expect(st.attempt).toBe(2);
    expect(st.variant.id).toBe("2-1-b");
    expect(st.knob).toBe(60);
    expect(st.prediction).toBeNull();
  });

  it("never uses the holdout version for practice", () => {
    for (let a = 1; a <= 6; a++) expect(variantForAttempt(POLLING_VARIANTS, a).holdout).toBeFalsy();
  });

  it("steps the knob and stops at the ends", () => {
    expect(stepKnob(POLLING_INTERVALS, 60, -1)).toBe(30);
    expect(stepKnob(POLLING_INTERVALS, 10, -1)).toBe(10);
    expect(stepKnob(POLLING_INTERVALS, 120, 1)).toBe(120);
  });
});
