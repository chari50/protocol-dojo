import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { concepts } from "../../../content/concepts";
import { findTerm, glossary } from "../../../core/glossary";
import { deliveryRun, hourReads, lateReads, sendOutcome } from "../../../engine";
import { getUnitView } from "../registry";
import {
  CHECK_ATTEMPTS,
  CHECK_LAST_STATUS,
  CHECK_ROW_COUNT,
  DEDUP_DONE,
  TASK_GOAL as DEDUP_GOAL,
  TASKS as DEDUP_TASKS,
  DEDUP_VARIANTS,
  DEDUP_WORDS,
  dedupSheetStage,
  dedupSheetTouch,
  dedupSim,
  taskText as dedupTaskText,
  dedupVars,
  gatewayLine,
  variantRows,
} from "./dedup-variants";
import { parseDrillContent } from "./drill/content";
import {
  CHECK_LATE,
  CHECK_RUN,
  CHECK_SAVED,
  LATE_DONE,
  TASK_GOAL as LATE_GOAL,
  TASKS as LATE_TASKS,
  LATE_VARIANTS,
  LATE_WORDS,
  lateSheetStage,
  lateSheetTouch,
  lateSim,
  taskText as lateTaskText,
  lateVars,
  rowsAt,
  SCENE,
  savedAt,
  variantCount,
  variantScene,
} from "./late-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 6-4 (dedup) and 7-3 (late). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "6-4",
    sim: "dedup",
    variants: DEDUP_VARIANTS,
    vars: (v: unknown) => dedupVars(v as never),
    done: DEDUP_DONE,
    /** The term's word and its English header name: kept off the whole 触る screen (L-055・L-166). */
    parts: ["冪等", "Idempotency", "idempot"],
  },
  {
    id: "7-3",
    sim: "late",
    variants: LATE_VARIANTS,
    vars: (v: unknown) => lateVars(v as never),
    done: LATE_DONE,
    parts: ["再集計", "集計し直"],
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

describe.each(UNITS)("unit $id", ({ id, sim, variants, vars, done, parts }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);
  const touch = getUnitView(sim)?.sheetTouch?.(unit, []) ?? "";

  it("has its view registered with the sheet texts, and one holdout", () => {
    expect(unit.sim).toBe(sim);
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
      expect(fill(c.predict.question, vars(v)).length).toBeLessThanOrEqual(40);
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
    expect(c.check.undecidable).toBeDefined();
  });

  it("names the term after the pick, uses the word once in the 確認, and never on 触る (L-055・L-151・L-166)", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    // A reading goes in the naming sentence only: a bracket on the answer alone gives it away.
    expect(c.term.name).toMatch(new RegExp(`^これを${c.term.word}(（[ぁ-ん]+）)?と呼びます。$`));
    for (const x of c.term.choices) expect(x, x).not.toMatch(/[（(]/);
    expect(touch).not.toBe("");
    for (const w of parts) {
      expect(touch, w).not.toContain(w);
      expect(done, w).not.toContain(w);
      expect(unit.title).not.toContain(w);
      expect(unit.goal).not.toContain(w);
      expect(c.touch.instruction).not.toContain(w);
      for (const o of c.predict.options) expect(o.text).not.toContain(w);
      for (const v of variants) expect(fill(c.predict.answer, vars(v))).not.toContain(w);
      for (const s of c.check.statements) expect(s.text).not.toContain(w);
      expect(c.check.fix).not.toContain(w);
    }
    const once = `${c.check.asked}\n${c.check.explain}`.split(c.term.word).length - 1;
    expect(once).toBe(1);
    // The distractors are not words the screens define (L-157), and one of them is used in the
    // 確認 without being defined, so it cannot be dropped as a word never seen (L-055).
    const wrongs = c.term.choices.filter((x) => x !== c.term.word);
    const answered = glossary.map((e) => e.word.ja);
    for (const d of wrongs) {
      // Not a term another unit answers (that one is dropped at sight).
      expect(answered, d).not.toContain(d);
      expect(touch, d).not.toContain(d);
      expect(done, d).not.toContain(d);
      for (const r of unit.requires ?? []) {
        const concept = concepts.find((x) => x.id === r);
        expect(concept?.name, d).not.toContain(d);
      }
    }
    expect(wrongs.some((d) => `${c.check.asked}\n${c.check.explain}`.includes(d))).toBe(true);
  });

  it("has no number followed by 件 or 日 in the title, goal or can_do (L-094)", () => {
    for (const t of [unit.title, unit.goal, unit.can_do]) expect(t).not.toMatch(/\d+\s*[件日]/);
  });
});

describe("6-4 dedup", () => {
  const unit = read("6-4");
  const c = parseDrillContent(unit.sections);

  it("takes every 予想 answer from the engine, and the reply and the request versions differ", () => {
    expect(DEDUP_VARIANTS.map(variantRows)).toEqual([2, 1, 3]);
    for (const v of DEDUP_VARIANTS) {
      const x = dedupVars(v);
      expect(x.answer?.startsWith(`${x.right}行です。`)).toBe(true);
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
    }
    // The near miss (the request never arrived) is an option of the reply version, and back.
    const [a, b] = DEDUP_VARIANTS.map(dedupVars);
    expect([a?.w1, a?.w2]).toContain(b?.right);
    expect([b?.w1, b?.w2]).toContain(a?.right);
  });

  it("logs the same gateway lines whether the request or the reply was cut", () => {
    const reply = deliveryRun("reply", "append").attempts.map(gatewayLine);
    const request = deliveryRun("request", "append").attempts.map(gatewayLine);
    expect(reply).toEqual(request);
    expect(deliveryRun("reply", "append").rows).not.toBe(deliveryRun("request", "append").rows);
  });

  it("treats the 409 of a known number as delivered, as the product's classify_response", () => {
    const run = deliveryRun("reply", "key");
    expect(run.attempts.at(-1)?.seen).toBe(409);
    expect(sendOutcome(409)).toBe("delivered");
    expect(run.rows).toBe(1);
  });

  it("marks a task done only on a send in the state it asks for", () => {
    expect(dedupSim([]).done).toEqual([]);
    expect(dedupSim([{ action: "cut", cut: "reply" }]).done).toEqual([]);
    const all = DEDUP_TASKS.flatMap((k) => [
      { action: "cut", cut: DEDUP_GOAL[k].cut },
      { action: "receiver", receiver: DEDUP_GOAL[k].receiver },
      { action: "send" },
    ]);
    expect(dedupSim(all).done).toEqual([...DEDUP_TASKS]);
    expect(dedupSim([{ action: "cut", cut: "nowhere" }]).cut).toBe("none");
    for (const k of DEDUP_TASKS) {
      const g = DEDUP_GOAL[k];
      const rows = deliveryRun(g.cut, g.receiver).rows;
      // The DB keeps one value, not a 点 (a point of the equipment) nor a 行 (L-186).
      if (g.receiver === "series")
        expect(rows === 1 && dedupTaskText(k).done.startsWith("残った値は1つ")).toBe(true);
      else expect(dedupTaskText(k).done).toMatch(new RegExp(`^残ったのは ${rows}行`));
    }
  });

  it("asks the 確認 at the numbered receiver's 409, not the reverse of 触る's first try (L-117)", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("409");
    expect(wrong).toContain("outbox に残り");
    expect(sendOutcome(409)).toBe("delivered");
    expect([CHECK_ROW_COUNT, CHECK_ATTEMPTS, CHECK_LAST_STATUS]).toEqual([1, 2, 409]);
    expect(c.check.asked).toContain(`「2回目: ${CHECK_LAST_STATUS}」`);
    expect(c.check.asked).toContain(`${CHECK_ROW_COUNT}行ある`);
    expect(c.check.explain).toContain(`${CHECK_ROW_COUNT}行のまま`);
    const stage = dedupSheetStage(DEDUP_VARIANTS[0] as never, "check");
    expect(stage.split("9a7c51d0").length - 1).toBe(CHECK_ROW_COUNT);
    expect(stage).toContain(`2回目 ${CHECK_LAST_STATUS}`);
    // 触る never says what this product does with a 409: that is 6-1's (L-117).
    const touch = dedupSheetTouch();
    expect(touch).not.toMatch(/409[^。]*outbox から消/);
    // The scene of the 6-4-a 予想 (a table that adds) is not the 確認's.
    expect(c.check.asked).not.toContain("足していく");
  });

  it("keeps the words and the touch sheet in order: the notes after a send come under the heading", () => {
    const sheet = dedupSheetTouch();
    const cut = sheet.indexOf("ためしたあとに出る文");
    expect(cut).toBeGreaterThan(0);
    for (const k of DEDUP_TASKS) expect(sheet.indexOf(dedupTaskText(k).done)).toBeGreaterThan(cut);
    for (const [w] of DEDUP_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});

describe("7-3 late", () => {
  const unit = read("7-3");
  const c = parseDrillContent(unit.sections);

  it("takes every 予想 answer from the engine, with all reads and the late reads as options", () => {
    expect(LATE_VARIANTS.map(variantCount)).toEqual([4, 2, 5]);
    for (const v of LATE_VARIANTS) {
      const x = lateVars(v);
      const sc = variantScene(v);
      expect(x.w1).toBe(String(hourReads(sc).length));
      expect(x.w2).toBe(String(lateReads(sc).length));
      expect(Number(x.right) + Number(x.w2)).toBe(Number(x.w1));
      expect(x.answer?.startsWith(`${x.right}件です。`)).toBe(true);
      // The figure shows when the line was down, not the reads it counts (L-096).
      const fig = lateSheetStage(v, "predict");
      expect(fig).toContain(v.cutFrom);
      expect(fig).not.toContain(`${x.right}件`);
    }
  });

  it("keeps the saved mean until a run computes the hour again", () => {
    expect(savedAt("once", "14:10")?.count).toBe(3);
    expect(savedAt("once", "15:30")?.count).toBe(3);
    expect(savedAt("redo", "14:10")?.count).toBe(3);
    expect(savedAt("redo", "15:30")).toMatchObject({ count: 6, mean: 17.3, at: "15:10" });
    expect(savedAt("once", "15:30")?.mean).toBe(16.3);
    expect(rowsAt("14:10").filter((r) => r.received === null)).toHaveLength(lateReads(SCENE).length);
    expect(rowsAt("15:30").every((r) => r.received !== null)).toBe(true);
  });

  it("marks a task done only in the state it asks for, in any order", () => {
    expect(lateSim([]).done).toEqual([]);
    const acts = [
      { action: "job", job: "once" },
      { action: "clock", clock: "15:30" },
      { action: "job", job: "redo" },
    ];
    expect(lateSim(acts).done).toEqual([...LATE_TASKS]);
    expect(lateSim([{ action: "clock", clock: "99:99" }]).clock).toBe("14:10");
    for (const k of LATE_TASKS) {
      const g = LATE_GOAL[k];
      expect(lateTaskText(k).done).toContain(`${savedAt(g.job, g.clock)?.count}件から`);
    }
  });

  it("asks the 確認 about delaying the job, which 触る never tries (L-117), with numbers from the engine", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    const touch = lateSheetTouch();
    expect(wrong).toContain("毎時50分");
    expect(wrong).toContain(`${CHECK_RUN} に13時台`);
    expect(touch).not.toContain("50分");
    expect(wrong).not.toContain("received_ts");
    expect(CHECK_RUN).toBe("14:50");
    expect(CHECK_SAVED).toBe(2);
    expect(CHECK_LATE).toBe(4);
    expect(c.check.explain).toContain(`${CHECK_LATE}件`);
    expect(c.check.explain).toContain(`${CHECK_RUN} には`);
    expect(c.check.explain).toContain(`${CHECK_SAVED}件から`);
  });

  it("says 返事 nowhere (a notice is not a reply, L-044), and keeps the words before the notes", () => {
    const all = [...Object.values(unit.sections), LATE_DONE, lateSheetTouch()].join("\n");
    expect(all).not.toContain("返事");
    const sheet = lateSheetTouch();
    const cut = sheet.indexOf("ためしたあとに出る文");
    for (const k of LATE_TASKS) expect(sheet.indexOf(lateTaskText(k).done)).toBeGreaterThan(cut);
    for (const [w] of LATE_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});
