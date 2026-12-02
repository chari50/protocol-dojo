import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES, checkTermInConcepts } from "../../../content/checks";
import { concepts } from "../../../content/concepts";
import { findTerm, glossary } from "../../../core/glossary";
import { aggOf, lastOf, meanTimesHours, seriesAfter, shareOf } from "../../../engine";
import { getUnitView } from "../registry";
import {
  TASKS as AG_TASKS,
  AGG_DONE,
  AGG_VARIANTS,
  AGG_WORDS,
  predictNumbers as aggNumbers,
  aggSheetStage,
  aggSheetTouch,
  aggSim,
  aggVars,
  cellNote,
  TOUCH_READS,
} from "./aggkind-variants";
import { parseDrillContent } from "./drill/content";
import {
  countsFor,
  SERIES_DONE,
  SERIES_VARIANTS,
  SERIES_WORDS,
  TASKS as SK_TASKS,
  predictNumbers as seriesNumbers,
  seriesSheetStage,
  seriesSheetTouch,
  seriesSim,
  seriesVars,
  stateNote,
} from "./serieskeys-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 7-5 (aggkind) and 7-6 (serieskeys). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "7-5",
    sim: "aggkind",
    variants: AGG_VARIANTS,
    vars: (v: unknown) => aggVars(v as never),
    stage: (v: unknown, step: "predict" | "check") => aggSheetStage(v as never, step),
    done: AGG_DONE,
    words: AGG_WORDS,
    tasks: AG_TASKS,
    /** The term's word and its parts: kept off the whole 触る screen (L-055・L-166・L-296). */
    parts: ["集約関数", "集約"],
    level: "practice",
  },
  {
    id: "7-6",
    sim: "serieskeys",
    variants: SERIES_VARIANTS,
    vars: (v: unknown) => seriesVars(v as never),
    stage: (v: unknown, step: "predict" | "check") => seriesSheetStage(v as never, step),
    done: SERIES_DONE,
    words: SERIES_WORDS,
    tasks: SK_TASKS,
    parts: ["カーディナリティ", "cardinality"],
    level: "deep",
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
const numbersIn = (text: string) => (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);

describe.each(UNITS)("unit $id", ({ id, sim, variants, vars, stage, done, words, tasks, parts, level }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);
  const touch = getUnitView(sim)?.sheetTouch?.(unit, []) ?? "";

  it("is a required unit with its view, the sheet texts and one holdout", () => {
    expect(unit.sim).toBe(sim);
    expect(unit.level).toBe(level);
    expect(unit.required).toBe(true);
    const view = getUnitView(sim);
    expect(view?.sheetStage?.(unit, [], "predict")).toMatch(/^画面の図/);
    expect(view?.sheetStage?.(unit, [], "check")).toMatch(/^画面の図/);
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("asks a 予想 whose answer differs between versions and from every number on its figure", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    const answers = variants.map((v) => vars(v).right ?? "");
    expect(new Set(answers).size).toBe(answers.length);
    for (const v of variants) {
      const x = vars(v);
      const opts = c.predict.options.map((o) => fill(o.text, x));
      expect(new Set(opts).size).toBe(opts.length);
      for (const o of opts) expect(o).not.toMatch(/\{\w+\}/);
      expect([...fill(c.predict.question, x)].length).toBeLessThanOrEqual(40);
      expect(fill(c.predict.answer, x)).not.toMatch(/\{\w+\}/);
      // The 2-7/2-8 judge: the answer is no number printed on the figure or in the question.
      const shown = numbersIn(`${stage(v, "predict")}\n${fill(c.predict.question, x)}`);
      expect(shown, x.right).not.toContain(Number(x.right));
      for (const t of [unit.title, unit.goal, unit.can_do]) expect(t).not.toContain(x.right ?? "");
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

  it("names the term after the pick, uses it once in the 解説 with its distractors, and never on 触る", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.name.startsWith(`これを${c.term.word}と呼びます。`)).toBe(true);
    expect(touch).not.toBe("");
    for (const w of parts) {
      const lw = w.toLowerCase();
      expect(touch.toLowerCase(), w).not.toContain(lw);
      expect(done, w).not.toContain(w);
      expect(c.term.question, w).not.toContain(w);
      for (const t of [unit.title, unit.goal, unit.can_do, c.touch.instruction, unit.sections.問い ?? ""])
        expect(t.toLowerCase(), w).not.toContain(lw);
      expect((unit.mentor_note ?? "").toLowerCase(), w).not.toContain(lw);
      for (const v of variants) for (const x of Object.values(vars(v))) expect(x, w).not.toContain(w);
      for (const s of c.check.statements) expect(s.text).not.toContain(w);
      expect(c.check.fix).not.toContain(w);
      expect(c.check.asked).not.toContain(w);
    }
    const check = unit.sections.確認 ?? "";
    expect(check.split(c.term.word).length - 1).toBe(1);
    expect(c.check.explain).toContain(c.term.word);
    expect(check).not.toMatch(new RegExp(`${c.term.word}[）)]`));
    expect(check).not.toMatch(new RegExp(`[（(]${c.term.word}`));
    for (const v of variants)
      for (const step of ["predict", "check"] as const) expect(stage(v, step)).not.toContain(c.term.word);
    // L-157・L-307: distractors are no glossary word, not on 触る, not in concepts.json.
    const wrongs = c.term.choices.filter((x) => x !== c.term.word);
    for (const d of wrongs) {
      expect(
        glossary.map((e) => e.word.ja),
        d,
      ).not.toContain(d);
      expect(touch, d).not.toContain(d);
      expect(done, d).not.toContain(d);
      expect(conceptsText, d).not.toContain(d);
      expect(d).not.toMatch(/[（(]/);
    }
    // #48: every distractor is used exactly once before the 用語 step, in the 解説's list
    // together with the word and a 4th word that is not a choice (the 2-7/2-8 judge).
    for (const v of variants) {
      const before = `${fill(c.predict.answer, vars(v))}\n${unit.sections.確認}`;
      for (const d of wrongs) expect(before.split(d).length - 1, d).toBe(1);
    }
    const list = c.check.explain.split("。").find((s) => s.includes(c.term.word)) ?? "";
    for (const d of wrongs) expect(list).toContain(d);
    expect(list.split("・").length).toBe(4);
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
    for (const cid of [...(unit.teaches ?? []), ...(unit.deepens ?? []), ...(unit.requires ?? [])]) {
      const x = concepts.find((k) => k.id === cid);
      for (const w of parts) {
        expect(x?.name.toLowerCase()).not.toContain(w.toLowerCase());
        expect(x?.short.toLowerCase()).not.toContain(w.toLowerCase());
        expect(JSON.stringify(x?.aliases ?? {}).toLowerCase()).not.toContain(w.toLowerCase());
      }
    }
  });

  it("has no number followed by 件 or 日 in the title, goal or can_do, and says 返事 nowhere", () => {
    for (const t of [unit.title, unit.goal, unit.can_do]) expect(t).not.toMatch(/\d+\s*[件日]/);
    const all = [...Object.values(unit.sections), done, touch].join("\n");
    expect(all).not.toContain("返事");
    expect(unit.mentor_note?.length ?? 0).toBeLessThanOrEqual(200);
  });

  it("keeps the words before the notes on the touch sheet", () => {
    const cut = touch.indexOf("ためしたあとに出る文");
    expect(cut).toBeGreaterThan(0);
    for (const [w] of words) expect(touch.indexOf(w)).toBeLessThan(cut);
    for (const t of tasks) expect(touch.lastIndexOf(t.doneText)).toBeGreaterThan(cut);
  });
});

describe("7-5 aggkind", () => {
  const unit = read("7-5");
  const c = parseDrillContent(unit.sections);

  it("takes the 予想 from the engine: the mean of a meter's readings, not what was used", () => {
    expect(AGG_VARIANTS.map((v) => aggNumbers(v).right)).toEqual([2400, 8185, 601]);
    for (const v of AGG_VARIANTS) {
      const n = aggNumbers(v);
      expect(n.w1).toBe(aggOf(v.reads, "span"));
      expect(n.w2).not.toBe(n.right);
      // The near miss is the meter's number now, not the mean of the differences (L-321・L-327).
      expect(n.w2).toBe(lastOf(v.reads));
      expect(v.reads).not.toContain(n.right);
      // The deciding rule (the mean, how many reads) is on the figure (L-165).
      const fig = aggSheetStage(v, "predict");
      expect(fig).toContain("読んだ値の合計 ÷ 読んだ回数");
      expect(fig).toContain("5回");
      expect(aggVars(v).answer?.startsWith(`${n.right} kWh です。`)).toBe(true);
    }
    // 4-8's and 7-4's 予想 numbers are not reused (L-300).
    for (const v of AGG_VARIANTS)
      for (const r of v.reads) expect([999990, 999985, 999970, 15, 6, 12, 25.4, 29.5]).not.toContain(r);
  });

  it("fills the table only for the ways tried, and is done after all nine", () => {
    expect(aggSim([]).done).toBe(false);
    const acts = (["ra", "kw", "kwh"] as const).flatMap((p) =>
      (["mean", "max", "span"] as const).map((kind) => ({ action: "agg", point: p, kind })),
    );
    expect(aggSim(acts.slice(0, 8)).done).toBe(false);
    expect(aggSim(acts).done).toBe(true);
    expect(aggSim([{ action: "agg", point: "x", kind: "mean" }]).cells.size).toBe(0);
    expect(cellNote("kwh", "span")).toContain(`+${aggOf(TOUCH_READS.kwh, "span")} kWh`);
    expect(cellNote("kwh", "mean")).toContain("使った量ではありません");
    // The mean power × 6 h and the energy used both come from the engine (L-325).
    const est = meanTimesHours(TOUCH_READS.kw, 6);
    expect(est).toBe(245);
    expect(cellNote("kw", "mean")).toContain(`約 ${est} kWh`);
    expect(cellNote("kw", "mean")).toContain(`${aggOf(TOUCH_READS.kwh, "span")} kWh`);
    expect(cellNote("kw", "max")).toContain("デマンド");
    // The gap is from weighting the 7 reads alike, not from reading once an hour (L-325).
    expect(cellNote("kw", "mean")).toContain("同じ重さで平均");
    expect(cellNote("kw", "mean")).not.toContain("その間の変化");
  });

  it("keeps the term's characters from being the only clue (L-340)", () => {
    expect(c.term.choices).toEqual(["数値関数", "集約関数", "分析関数"]);
    for (const t of [unit.title, unit.goal, unit.can_do, c.predict.question, c.touch.instruction])
      for (const w of ["まとめ", "集計"]) expect(t, w).not.toContain(w);
    for (const [dt] of AGG_WORDS) expect(dt).not.toContain("まとめ");
    for (const t of AG_TASKS) expect(t.label).not.toContain("まとめ");
    const t74 = parseDrillContent(read("7-4").sections).term.tomorrow;
    expect(t74).not.toContain("集計");
  });

  it("says in which row each difference goes, so the day's 24 are 0時台〜23時台 (L-328)", () => {
    expect(c.check.asked).toContain("その1時間の始まりの時刻の行");
    expect(c.check.asked).toContain("読んだ有効電力のいちばん高い値");
    const v = AGG_VARIANTS[0];
    if (v) expect(aggSheetStage(v, "check")).toContain("始まりの時刻の行");
  });

  it("asks the 確認 about averaging hourly amounts, which neither 予想 nor 触る show (L-117・L-317)", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("24個の差");
    expect(wrong).toContain("平均");
    expect(aggSheetTouch()).not.toContain("24個");
    expect(aggSheetTouch()).not.toContain("1日");
    for (const v of AGG_VARIANTS) expect(aggVars(v).answer).not.toContain("24個");
    expect(c.check.explain).toContain(`${shareOf(960, 24)} kWh`);
  });

  it("is previewed by 7-4 through its 予想, not its 確認 (L-305)", () => {
    const t74 = parseDrillContent(read("7-4").sections).term.tomorrow;
    expect(t74).toContain("平均");
    expect(t74).not.toContain("使用量");
    expect(t74).not.toContain("差");
  });
});

describe("7-6 serieskeys", () => {
  const unit = read("7-6");
  const c = parseDrillContent(unit.sections);

  it("takes the 予想 from the engine: counts multiplied, unit not, quality bounded", () => {
    expect(SERIES_VARIANTS.map((v) => seriesNumbers(v).right)).toEqual([200, 80, 180]);
    expect(SERIES_VARIANTS.map((v) => seriesNumbers(v).w1)).toEqual([50, 320, 45]);
    expect(SERIES_VARIANTS.map((v) => seriesNumbers(v).w2)).toEqual([54, 84, 49]);
    // 7-2's 予想 numbers are not reused (L-300).
    for (const v of SERIES_VARIANTS)
      for (const x of Object.values(seriesNumbers(v))) expect([2, 3, 288, 432, 576]).not.toContain(x);
    // The deciding rule (a different value makes another series; what the column holds) is on the figure.
    for (const v of SERIES_VARIANTS) {
      const fig = seriesSheetStage(v, "predict");
      expect(fig).toContain("1つでも違えば、別の系列");
      expect(fig).toContain(v.extra);
    }
  });

  it("grows only with a per-read column, and marks each task only when its column shows", () => {
    expect(countsFor(new Set())).toEqual([12, 12, 12]);
    expect(countsFor(new Set(["unit"]))).toEqual([12, 12, 12]);
    expect(countsFor(new Set(["quality"]))).toEqual([48, 48, 48]);
    expect(countsFor(new Set(["measurement_id", "quality"]))).toEqual([1728, 51840, 630720]);
    expect(seriesSim([]).done).toBe(false);
    const hidden = seriesSim([
      { action: "col", col: "measurement_id" },
      { action: "col", col: "unit" },
    ]);
    expect(hidden.tasks).toEqual({ unit: false, quality: false, measurement_id: true });
    const all = seriesSim(["unit", "quality", "measurement_id"].map((col) => ({ action: "col", col })));
    expect(all.done).toBe(true);
    expect(
      seriesSim([
        { action: "col", col: "unit" },
        { action: "col", col: "unit" },
      ]).on.size,
    ).toBe(0);
  });

  it("asks the 確認 about a timestamp rounded to the date, which 触る never adds (L-117・L-326)", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("日付に丸めて");
    const t = seriesSheetTouch();
    expect(t).not.toContain("timestamp");
    expect(t).not.toContain("丸め");
    expect(c.check.asked).toContain("300点");
    const perDay = [{ kinds: 1, perDay: true }];
    expect(c.check.explain).toContain(`${seriesAfter(300, 10, 1, perDay)}本`);
    expect(c.check.explain).toContain(`${seriesAfter(300, 10, 30, perDay)}本`);
    expect(c.check.explain).toContain(`${seriesAfter(300, 10, 365, perDay)}本`);
    expect(seriesAfter(300, 10, 365, perDay)).toBe(109500);
    expect(c.check.explain).toContain("索引");
    // A time-derived column with a bounded number of values is a correct option, so
    // "anything from timestamp is wrong" does not decide the answer (L-341).
    const right = c.check.statements.filter((s) => !s.correct).map((s) => s.text);
    expect(right.some((t) => t.includes("曜日") && t.includes("7本より増えません"))).toBe(true);
    expect(SERIES_DONE).not.toContain("だけ");
  });

  it("says why quality does not multiply a per-read column, and that counts are running totals", () => {
    expect(stateNote(new Set(["unit", "quality", "measurement_id"]))).toContain(
      "quality を入れても数は変わりません",
    );
    expect(stateNote(new Set(["measurement_id"]))).not.toContain("quality");
    expect(seriesSheetTouch()).toContain("それまでにできた系列の合計");
    expect(seriesSheetTouch()).toContain("unit・quality・measurement_id");
  });

  it("is previewed by 7-5 through its 予想, and previews 7-7's 予想 (6-5 → 6-6 chains the same way)", () => {
    // 7-5 does not name quality, so it does not lead to 7-6-b's ×4 (L-342).
    const t75 = parseDrillContent(read("7-5").sections).term.tomorrow;
    expect(t75).toContain("1つ足す");
    expect(t75).not.toContain("quality");
    expect(c.term.tomorrow).toContain("印で探すと");
  });
});
