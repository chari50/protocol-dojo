import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { concepts } from "../../../content/concepts";
import { findTerm, glossary } from "../../../core/glossary";
import { backoffSendsToDelivery, backoffTimes, productHow, retryRun, sendOutcome } from "../../../engine";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import {
  AGES,
  ageNote,
  ageView,
  CHECK_MAX,
  CHECK_MEAN,
  RAW_DAYS,
  RETAIN_DONE,
  RETAIN_VARIANTS,
  RETAIN_WORDS,
  ROWS_HOUR_YEAR,
  ROWS_RAW_YEAR,
  retainSheetStage,
  retainSheetTouch,
  retainTouch,
  retainVars,
} from "./retain-variants";
import {
  CHECK_PILE,
  RETRY_DONE,
  RETRY_VARIANTS,
  RETRY_WORDS,
  RUNS,
  retrySheetStage,
  retrySheetTouch,
  retryTouch,
  retryVars,
  runNote,
} from "./retry-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 6-3 (retry) and 7-4 (retain). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "6-3",
    sim: "retry",
    variants: RETRY_VARIANTS,
    vars: (v: unknown) => retryVars(v as never),
    done: RETRY_DONE,
    parts: ["バックオフ", "backoff"],
  },
  {
    id: "7-4",
    sim: "retain",
    variants: RETAIN_VARIANTS,
    vars: (v: unknown) => retainVars(v as never),
    done: RETAIN_DONE,
    /** The term and its plain Japanese name (the same idea, L-157). */
    parts: ["ダウンサンプリング", "間引"],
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
const ANSWERED_BEFORE = glossary.map((e) => e.word.ja);

describe.each(UNITS)("unit $id", ({ id, sim, variants, vars, done, parts }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);
  const touch = getUnitView(sim)?.sheetTouch?.(unit, []) ?? "";

  it("is a required practice unit with its view, sheet texts and one holdout", () => {
    expect(unit.level).toBe("practice");
    expect(unit.required).toBe(true);
    expect(unit.sim).toBe(sim);
    const view = getUnitView(sim);
    expect(view?.sheetStage?.(unit, [], "predict")).toMatch(/^画面の図/);
    expect(view?.sheetStage?.(unit, [], "check")).toMatch(/^画面の図/);
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("asks a 予想 whose answer differs between the learning versions, and not in the title or goal", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    const right = c.predict.options.find((o) => o.correct)?.text ?? "";
    const answers = variants.map((v) => fill(right, vars(v)));
    const learning = variants.map((v, i) => (v.holdout ? null : answers[i])).filter((a) => a !== null);
    expect(new Set(learning).size).toBe(learning.length);
    for (const v of variants) {
      const opts = c.predict.options.map((o) => fill(o.text, vars(v)));
      expect(new Set(opts).size).toBe(opts.length);
      for (const o of opts) {
        expect(o).not.toMatch(/\{\w+\}/);
        for (const r of REASONS) expect(o).not.toContain(r);
      }
      const q = fill(c.predict.question, vars(v));
      expect([...q].length, q).toBeLessThanOrEqual(40);
      expect(fill(c.predict.answer, vars(v))).not.toMatch(/\{\w+\}/);
      const a = fill(right, vars(v));
      for (const text of [unit.title, unit.goal, unit.can_do]) expect(text).not.toContain(a);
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

  it("keeps can_do and できること off the 確認's answer (L-007・L-178)", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    const core = wrong.replace(/。$/, "").slice(0, 8);
    expect(unit.can_do).not.toContain(core);
    expect(c.term.canDo).not.toContain(core);
  });

  it("names the term after the pick, uses the word once in the 確認, and never on 触る (L-055・L-166・L-177)", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.name).toBe(`これを${c.term.word}と呼びます。`);
    expect(touch).not.toBe("");
    for (const w of parts) {
      expect(touch, w).not.toContain(w);
      expect(done, w).not.toContain(w);
      expect(unit.title).not.toContain(w);
      expect(unit.goal).not.toContain(w);
      expect(unit.can_do).not.toContain(w);
      expect(c.predict.question).not.toContain(w);
      expect(c.touch.instruction).not.toContain(w);
      for (const v of variants) for (const x of Object.values(vars(v))) expect(x).not.toContain(w);
      for (const s of c.check.statements) expect(s.text).not.toContain(w);
      expect(c.check.fix).not.toContain(w);
      for (const st of ["predict", "check"] as const)
        expect(getUnitView(sim)?.sheetStage?.(unit, [], st)).not.toContain(w);
    }
    const check = unit.sections.確認 ?? "";
    expect(check.split(c.term.word).length - 1).toBe(1);
    expect(check).not.toMatch(new RegExp(`${c.term.word}[）)]`));
    expect(check).not.toMatch(new RegExp(`[（(]${c.term.word}`));
    const wrongs = c.term.choices.filter((x) => x !== c.term.word);
    for (const d of wrongs) {
      expect(touch, d).not.toContain(d);
      expect(done, d).not.toContain(d);
      expect(ANSWERED_BEFORE, d).not.toContain(d);
      for (const r of unit.requires ?? []) expect(concepts.find((x) => x.id === r)?.name, d).not.toContain(d);
    }
    expect(wrongs.some((d) => `${c.check.asked}\n${c.check.explain}`.includes(d))).toBe(true);
  });

  it("uses term distractors no card, term or other unit defines (L-295・L-307)", () => {
    // A distractor may sit in another unit's term choices, but nowhere else: not in the concept
    // cards (names, aliases, primers), the glossary, or another unit's text.
    const wrongs = c.term.choices.filter((x) => x !== c.term.word);
    const dir = new URL("../../../../content/", import.meta.url);
    const primers = readdirSync(new URL("concept-primers/", dir)).map((f) =>
      readFileSync(new URL(`concept-primers/${f}`, dir), "utf8"),
    );
    const others = readdirSync(new URL("units/", dir))
      .filter((f) => f !== `${id}.md`)
      .map((f) => readFileSync(new URL(`units/${f}`, dir), "utf8"));
    for (const d of wrongs) {
      expect(JSON.stringify(concepts), d).not.toContain(d);
      expect(JSON.stringify(glossary), d).not.toContain(d);
      for (const t of primers) expect(t, d).not.toContain(d);
      for (const t of others) {
        const rest = t
          .split("\n")
          .filter((l) => l.trim() !== `- ${d}`)
          .join("\n");
        expect(rest, d).not.toContain(d);
      }
    }
  });

  it("has no number followed by 件 or 日 in the title, goal or can_do (L-094)", () => {
    for (const t of [unit.title, unit.goal, unit.can_do]) expect(t).not.toMatch(/\d+\s*[件日]/);
  });
});

describe("6-3 retry", () => {
  const unit = read("6-3");
  const c = parseDrillContent(unit.sections);

  it("takes every 予想 answer from the engine; the cap and the every-30 s counts are the options", () => {
    expect(RETRY_VARIANTS.map((v) => retryVars(v).right)).toEqual(["10", "16", "12"]);
    for (const v of RETRY_VARIANTS) {
      const x = retryVars(v);
      expect(x.right).toBe(String(backoffTimes(v.downS).length));
      expect(x.w1).toBe(String(backoffTimes(v.downS, false).length));
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
      expect(x.answer?.startsWith(`${x.right}回です。`)).toBe(true);
      // The figure gives the schedule and the counting rule, not the count (L-096).
      const fig = retrySheetStage(v, "predict");
      expect(fig).toContain("最初の1回も数える");
      expect(fig).not.toContain(`${x.right}回`);
      expect(fig).toContain("届いた回は数えない");
      // The nearest misreading (count the send that goes through too) is an option of its own.
      expect(x.w2).toBe(String(backoffSendsToDelivery(v.downS)));
      expect(x.answer).toContain(`数えると ${x.w2}回`);
      // Times are minutes only, so none reads like the window (L-308).
      expect(x.answer).not.toMatch(/\d時間\d+秒/);
    }
  });

  it("keeps the other counting reading off every answer (L-145・L-308)", () => {
    // Counting the send that goes through as well must not give the answer, with or without the
    // cap: otherwise a learner who forgot the cap or misread what to count is marked right.
    for (const v of RETRY_VARIANTS) {
      const right = backoffTimes(v.downS).length;
      expect(backoffSendsToDelivery(v.downS), v.id).not.toBe(right);
      expect(backoffSendsToDelivery(v.downS, false), v.id).not.toBe(right);
    }
    // The 1-hour version this unit first had fails the guard, which is why 6-3-a is 1時間30分.
    expect(backoffSendsToDelivery(3600, false)).toBe(backoffTimes(3600).length);
  });

  it("runs the 触る from the engine, as the product's classify_response decides", () => {
    expect(retryRun("busy", "fixed")).toMatchObject({ requests: 61, deliveredAt: 600 });
    expect(retryRun("busy", "backoff")).toMatchObject({ requests: 6, deliveredAt: 930 });
    expect(retryRun("reject", "aside")).toMatchObject({ requests: 1, end: "aside" });
    expect(sendOutcome(429)).toBe("retry");
    expect(productHow(429)).toBe("backoff");
    expect(productHow(400)).toBe("aside");
    expect(productHow(422)).toBe("aside");
    expect(productHow(503)).toBe("backoff");
    expect(retryTouch([]).all).toBe(false);
    expect(retryTouch(RUNS.map((r) => ({ action: "run", ...r }))).all).toBe(true);
    expect(retryTouch([{ action: "run", scene: "nowhere", how: "fixed" }]).done).toEqual([]);
  });

  it("asks the 確認 about 422, which 触る never shows (L-117), with the pile from the engine", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("422");
    expect(retrySheetTouch()).not.toContain("422");
    expect(CHECK_PILE).toEqual({ kept: 432, perMinute: 432 });
    expect(c.check.explain).toContain(`${CHECK_PILE.kept}件`);
    expect(c.check.explain).toContain(`1分に ${CHECK_PILE.perMinute}回`);
  });

  it("keeps the words before the notes on the sheet", () => {
    const sheet = retrySheetTouch();
    const cut = sheet.indexOf("押したあとに出る文");
    expect(cut).toBeGreaterThan(0);
    for (const r of RUNS) expect(sheet.indexOf(runNote(r.scene, r.how))).toBeGreaterThan(cut);
    for (const [w] of RETRY_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});

describe("7-4 retain", () => {
  const unit = read("7-4");
  const c = parseDrillContent(unit.sections);

  it("takes every 予想 answer from the engine; the peak, the mean and the first read are the options", () => {
    expect(RETAIN_VARIANTS.map((v) => retainVars(v).right)).toEqual(["25.4", "29.5", "26.1"]);
    for (const v of RETAIN_VARIANTS) {
      const x = retainVars(v);
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
      expect(x.answer?.startsWith(`${x.right}℃です。`)).toBe(true);
      expect(retainSheetStage(v, "predict")).toContain(`生の値は${RAW_DAYS}日`);
    }
  });

  it("shows a peak sinking as the graph is drawn from coarser values (engine)", () => {
    const [d1, d40, d400] = AGES.map(ageView);
    expect(d1?.readings).toHaveLength(144);
    expect(d40?.readings).toHaveLength(24);
    expect(d400?.readings).toHaveLength(1);
    expect(d1?.top.value).toBe(27.9);
    expect(d40?.top.value).toBe(25.2);
    expect(d400?.top.value).toBe(23.5);
    expect(retainTouch(AGES.map((age) => ({ action: "view", age }))).all).toBe(true);
    expect(retainTouch([{ action: "view", age: 3 }]).seen).toEqual([]);
  });

  it("asks the 確認 about which aggregate a need keeps, with the numbers from the engine (L-117)", () => {
    expect(CHECK_MEAN).toBe(19);
    expect(CHECK_MAX).toBe(21);
    expect(c.check.explain).toContain("平均 19.0℃");
    expect(c.check.explain).toContain("21.0℃");
    const stmts = c.check.statements.map((s) => s.text).join("\n");
    expect(stmts).toContain(`${ROWS_HOUR_YEAR}件`);
    expect(stmts).toContain(`${ROWS_RAW_YEAR}件`);
    // The 触る says an hour can keep its maximum, but never that this need wants it: the 確認 makes
    // the learner choose it (L-117・L-299).
    const touch = retainSheetTouch();
    expect(touch).toContain("最大や最小にすることもできます");
    expect(touch).not.toContain("平均と最大");
    expect(touch).not.toContain("最大は捨て");
    expect(touch).not.toContain("最大を残");
  });

  it("keeps the words before the notes on the sheet", () => {
    const sheet = retainSheetTouch();
    const cut = sheet.indexOf("押したあとに出る文");
    expect(cut).toBeGreaterThan(0);
    for (const a of AGES) expect(sheet.indexOf(ageNote(a))).toBeGreaterThan(cut);
    for (const [w] of RETAIN_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});
