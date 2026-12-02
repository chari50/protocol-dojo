import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES, checkTermInAsked, checkTermInConcepts } from "../../../content/checks";
import { concepts } from "../../../content/concepts";
import { findTerm, glossary } from "../../../core/glossary";
import { checkSeries, everyRead, holdLastAsGood, qualityCounts, staleRun } from "../../../engine";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import {
  CHECK_ERROR_VALUE,
  countsFor,
  HOWS,
  PLAUSIBLE_DONE,
  PLAUSIBLE_VARIANTS,
  PLAUSIBLE_WORDS,
  type PlausibleVariant,
  PREDICT_RULES,
  plausibleNote,
  plausibleSheetStage,
  plausibleSheetTouch,
  plausibleTouch,
  plausibleVars,
  SCENES,
} from "./plausible-variants";
import {
  CUT_FROM,
  HELD,
  INTERVAL_S,
  ROOM,
  runFor,
  STALE_DONE,
  STALE_VARIANTS,
  STALE_WORDS,
  STUCK_S,
  staleNote,
  staleSheetStage,
  staleSheetTouch,
  staleTouch,
  staleVars,
} from "./stale-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 5-4 (stale) and 5-7 (plausible). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "5-4",
    sim: "stale",
    variants: STALE_VARIANTS,
    vars: (v: unknown) => staleVars(v as never),
    done: STALE_DONE,
    /** The term and its parts (L-296). */
    parts: ["前回値保持", "前回値", "値保持"],
  },
  {
    id: "5-7",
    sim: "plausible",
    variants: PLAUSIBLE_VARIANTS,
    vars: (v: unknown) => plausibleVars(v as never),
    done: PLAUSIBLE_DONE,
    parts: ["外れ値", "範囲外", "outlier"],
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

  it("keeps the term word out of the 確認 question and the cards shown before it (L-187・L-315)", () => {
    expect(checkTermInAsked(unit.sections.用語, unit.sections.確認)).toEqual([]);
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
  });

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
      for (const text of [unit.title, unit.goal, unit.can_do])
        expect(text).not.toMatch(new RegExp(`(?<![\\w\\d])${a}(?![\\w\\d])`));
    }
  });

  it("has a 確認 whose wrong claim has no absolute words or lone reason, a correct claim with one, and both whole answers", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
    const right = c.check.statements.filter((s) => !s.correct);
    expect(right.some((s) => ABSOLUTE.some((w) => s.text.includes(w)))).toBe(true);
    for (const r of REASONS) {
      const n = c.check.statements.filter((s) => s.text.includes(r)).length;
      expect(n === 0 || n >= 2, r).toBe(true);
    }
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
      expect(c.predict.answer).not.toContain(w);
      expect(c.touch.instruction).not.toContain(w);
      expect(c.term.question).not.toContain(w);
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
      expect(d).not.toMatch(/[（(]/);
      for (const r of unit.requires ?? []) expect(concepts.find((x) => x.id === r)?.name, d).not.toContain(d);
    }
    expect(wrongs.some((d) => `${c.check.asked}\n${c.check.explain}`.includes(d))).toBe(true);
  });

  it("uses term distractors no card, term or other unit defines (L-295・L-307)", () => {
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

describe("5-4 stale", () => {
  const unit = read("5-4");
  const c = parseDrillContent(unit.sections);

  it("takes every 予想 answer from the engine; behind the panel is good, the LAN is comm_error", () => {
    expect(STALE_VARIANTS.map((v) => staleVars(v).right)).toEqual(["good", "comm_error", "good"]);
    for (const v of STALE_VARIANTS) {
      const x = staleVars(v);
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
      expect(x.answer?.startsWith(`${x.right} です。`)).toBe(true);
      // The figure says how the panel answers, not what the gateway sends (L-042・L-096).
      const fig = staleSheetStage(v, "predict");
      expect(fig).toContain("そのレジスタの値で答える");
      expect(fig).not.toContain("good");
      expect(fig).not.toContain("comm_error");
    }
  });

  it("runs the 触る from the engine as the product does", () => {
    const after = ROOM.length - CUT_FROM;
    expect(qualityCounts(runFor("gw", null), CUT_FROM).comm_error).toBe(after);
    expect(qualityCounts(runFor("behind", null), CUT_FROM).good).toBe(after);
    expect(
      runFor("behind", null)
        .slice(CUT_FROM)
        .every((r) => r.value === HELD),
    ).toBe(true);
    // stuck_after_s: from 10:05 (300 s), 1200 s later is 10:25, flagged at exactly 1200 (>=).
    const stuck = runFor("behind", STUCK_S);
    expect(stuck.map((r) => r.quality)).toEqual([
      "good",
      "good",
      "good",
      "good",
      "good",
      "uncertain",
      "uncertain",
      "uncertain",
    ]);
    expect(
      staleRun(ROOM, CUT_FROM, "behind", INTERVAL_S, STUCK_S + 1).filter((r) => r.quality === "uncertain"),
    ).toHaveLength(2);
    // A failed read is never checked.
    expect(qualityCounts(runFor("gw", STUCK_S), CUT_FROM).uncertain).toBe(0);
    expect(staleNote("behind", STUCK_S)).toContain("10:25 から");
    const t = staleTouch([
      { action: "cut", cut: "gw" },
      { action: "cut", cut: "behind" },
      { action: "stuck", on: true },
    ]);
    expect(t.all).toBe(true);
    expect(staleTouch([{ action: "cut", cut: "nowhere" }]).done).toEqual([]);
  });

  it("asks the 確認 about the gateway filling in a good item, which 触る never shows (L-117)", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("good");
    const touch = staleSheetTouch();
    expect(touch).not.toContain("最後に読めた値を入れ");
    // The 解説's 10 items: the hold design fills all ten with good; the product sends ten comm_error.
    const reads = [
      { t: 0, value: 24.3 },
      ...Array.from({ length: 10 }, (_, i) => ({ t: (i + 1) * 60, value: null })),
    ];
    expect(holdLastAsGood(reads).filter((r, i) => i > 0 && r.quality === "good")).toHaveLength(10);
    expect(c.check.explain).toContain("10件とも good");
  });

  it("keeps the words before the notes on the sheet", () => {
    const sheet = staleSheetTouch();
    const cut = sheet.indexOf("ためしたあとに出る表と文");
    expect(cut).toBeGreaterThan(0);
    expect(sheet.indexOf(staleNote("behind", null))).toBeGreaterThan(cut);
    for (const [w] of STALE_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});

describe("5-7 plausible", () => {
  const unit = read("5-7");
  const c = parseDrillContent(unit.sections);

  it("takes every 予想 answer from the engine; the misreadings are the options (L-145)", () => {
    expect(PLAUSIBLE_VARIANTS.map((v) => plausibleVars(v).right)).toEqual(["2", "1", "2"]);
    for (const v of PLAUSIBLE_VARIANTS) {
      const x = plausibleVars(v);
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
      expect(x.answer?.startsWith(`${x.right}件です。`)).toBe(true);
      // です・ます: every sentence of the answer ends in です or ます (CLAUDE.md の文言のきまり).
      for (const sentence of (x.answer ?? "").split("。").filter((t) => t !== ""))
        expect(sentence, v.id).toMatch(/(です|ます|ましょう)$/);
      // The figure gives the columns, the reads and the rule that decides the answer: max_step
      // compares with the read just before, flagged or not (L-165・L-359).
      const fig = plausibleSheetStage(v, "predict");
      expect(fig).toContain("max_step 2.0");
      expect(fig).toContain("すぐ前の値は、印が付いた値でもそのまま比べる");
      // The flags come from the product's order: range first, then the jump from the read before.
      const flags = checkSeries(everyRead(v.values, 60), PREDICT_RULES).filter((f) => f !== null);
      expect(String(flags.length)).toBe(x.right);
    }
  });

  it("names the limit a value falls outside, low or high", () => {
    const low = plausibleVars({ id: "t-low", values: [24.1, 24.2, -5.0, 24.3, 24.4] }).answer ?? "";
    expect(low).toContain("13:02 の -5.0℃ は valid_min 0 の外です");
    expect(low).not.toContain("valid_max");
    const high = plausibleVars(PLAUSIBLE_VARIANTS[2] as PlausibleVariant).answer ?? "";
    expect(high).toContain("13:02 の 85.0℃ は valid_max 50 の外です");
  });

  it("shows marked and dropped reads from the engine", () => {
    expect(countsFor("range", "mark")).toEqual({ arrived: 10, marked: 2 });
    expect(countsFor("range", "drop")).toEqual({ arrived: 8, marked: 0 });
    expect(countsFor("jump", "mark")).toEqual({ arrived: 10, marked: 1 });
    expect(countsFor("jump", "drop")).toEqual({ arrived: 9, marked: 0 });
    expect(plausibleNote("jump", "drop")).toContain("13:05 に見えます");
    const all = SCENES.flatMap((scene) =>
      HOWS.flatMap((how) => [
        { action: "scene", scene },
        { action: "how", how },
      ]),
    );
    expect(plausibleTouch(all).all).toBe(true);
    expect(plausibleTouch([{ action: "scene", scene: "range" }]).done).toEqual([]);
  });

  it("asks the 確認 with the scaled error value from the engine (NUM-SCALE)", () => {
    expect(CHECK_ERROR_VALUE).toBe(3276.7);
    const stmts = c.check.statements.map((s) => s.text).join("\n");
    expect(stmts).toContain(`${CHECK_ERROR_VALUE}℃`);
    // The 触る never says where to hide a marked read on a graph only (L-117).
    expect(plausibleSheetTouch()).not.toContain("記録を残さず");
  });

  it("keeps the words before the notes on the sheet", () => {
    const sheet = plausibleSheetTouch();
    const cut = sheet.indexOf("ためしたあとに出る文");
    expect(cut).toBeGreaterThan(0);
    for (const s of SCENES)
      for (const h of HOWS) expect(sheet.indexOf(plausibleNote(s, h))).toBeGreaterThan(cut);
    for (const [w] of PLAUSIBLE_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});
