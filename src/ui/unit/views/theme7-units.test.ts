import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { findTerm } from "../../../core/glossary";
import {
  closedRangeCount,
  dayRecords,
  inRange,
  latestTableCount,
  minuteOf,
  rangeCount,
  rangeMinutes,
  sampleDayRecords,
  seriesCount,
} from "../../../engine";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import {
  CARDS,
  COLS,
  FAILED_NOTE,
  KEPT_SERIES,
  RENAMED_SERIES,
  RENAMED_SUFFIX,
  RIGHT_TAGS,
  SERIES_DOC_WORDS,
  SERIES_DONE,
  SERIES_VARIANTS,
  SORT_HINT,
  STAGE_RECORDS,
  seriesProgress,
  seriesSheetStage,
  seriesSheetTouch,
  seriesVars,
  seriesWith,
} from "./series-variants";
import {
  CHECK_HOUR_COUNT,
  moveRange,
  queryCount,
  rangeRule,
  TASK_GOAL,
  TASKS,
  TSDB_DONE,
  TSDB_VARIANTS,
  taskText,
  tsdbSheetStage,
  tsdbSheetTouch,
  tsdbSim,
  tsdbVars,
  variantCount,
} from "./tsdb-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 7-1 (tsdb) and 7-2 (series). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "7-1",
    sim: "tsdb",
    variants: TSDB_VARIANTS,
    vars: (v: unknown) => tsdbVars(v as never),
    done: TSDB_DONE,
    /** The term's word, or its parts: kept off the whole 触る screen (L-055・L-166). */
    parts: ["時系列DB"],
  },
  {
    id: "7-2",
    sim: "series",
    variants: SERIES_VARIANTS,
    vars: (v: unknown) => seriesVars(v as never),
    done: SERIES_DONE,
    parts: ["タグ", "フィールド"],
  },
] as const;

const ABSOLUTE = [
  "すべて",
  "全て",
  "必ず",
  "ゼロ",
  "だけ",
  "どれも",
  "どの回も",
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
  /** The whole 触る screen as text: the words, controls, notes after a pick and the done text. */
  const touch = getUnitView(sim)?.sheetTouch?.(unit, []) ?? "";

  it("has its view registered with the sheet texts, and one holdout", () => {
    expect(unit.sim).toBe(sim);
    const view = getUnitView(sim);
    expect(view?.sheetTouch).toBeDefined();
    expect(view?.sheetStage?.(unit, [], "predict")).toMatch(/^画面の図/);
    expect(view?.sheetStage?.(unit, [], "check")).toMatch(/^画面の図/);
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("asks a 予想 whose answer differs between the two learning versions, and not in the title or goal", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    const answers = variants.map((v) => fill(c.predict.options.find((o) => o.correct)?.text ?? "", vars(v)));
    const learning = variants.map((v, i) => (v.holdout ? null : answers[i])).filter((a) => a !== null);
    expect(new Set(learning).size).toBe(learning.length);
    for (const a of answers) {
      expect(a).not.toBe("");
      for (const text of [unit.title, unit.goal, unit.can_do]) expect(text).not.toContain(a);
    }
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
      if (wrong?.text.includes(r))
        expect(
          right.some((s) => s.text.includes(r)),
          r,
        ).toBe(true);
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(c.check.question).toContain(`誤っている${unit.claim_noun}はどれでしょう？`);
    expect(c.check.undecidable).toBeDefined();
    for (const t of [c.check.asked, c.check.fix, c.check.explain, ...c.check.statements.map((s) => s.text)])
      expect(t).not.toMatch(/\{\w+\}/);
  });

  it("asks for the term, names it after the pick, and uses the word once in the 確認, not on 触る (L-013・L-055・L-166)", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.question).not.toContain(c.term.word);
    expect(c.term.name).toBe(`これを${c.term.word}と呼びます。`);
    expect(touch).not.toBe("");
    for (const w of parts) expect(touch, w).not.toContain(w);
    const check = [c.check.asked, c.check.explain, ...c.check.statements.map((s) => s.text)].join("\n");
    expect(check).toContain(c.term.word);
    expect(unit.title).not.toContain(c.term.word);
    expect(unit.goal).not.toContain(c.term.word);
  });

  it("has no number followed by 件 or 日 in the title, goal or can_do (L-094)", () => {
    for (const t of [unit.title, unit.goal, unit.can_do]) expect(t).not.toMatch(/\d+\s*[件日]/);
  });

  it("says 返事 nowhere (a notice is not a reply, L-044)", () => {
    const all = [...Object.values(unit.sections), done, touch].join("\n");
    expect(all).not.toContain("返事");
  });
});

describe("7-1 tsdb", () => {
  it("counts a range with the start in and the stop out, as Flux range() does", () => {
    expect(inRange(minuteOf("13:00"), minuteOf("13:00"), minuteOf("14:00"))).toBe(true);
    expect(inRange(minuteOf("14:00"), minuteOf("13:00"), minuteOf("14:00"))).toBe(false);
    expect(rangeMinutes(10, 780, 840)).toEqual([780, 790, 800, 810, 820, 830]);
    expect(rangeCount(1, 10, 780, 840) + rangeCount(1, 10, 840, 900)).toBe(rangeCount(1, 10, 780, 900));
    expect(dayRecords(1, 10)).toBe(144);
    expect(latestTableCount(1, 10, 780, 840)).toBe(0);
    expect(() => rangeMinutes(7, 0, 60)).toThrow(RangeError);
  });

  it("takes every 予想 answer from the engine, and the versions differ", () => {
    expect(TSDB_VARIANTS.map(variantCount)).toEqual([6, 12, 10]);
    for (const v of TSDB_VARIANTS) {
      const vars = tsdbVars(v);
      expect(vars.w2).toBe(String(dayRecords(1, v.interval)));
      // Both ends in: the count of a reader who keeps the stop (the rule is on the figure).
      const [fh = 0, fm = 0] = v.from.split(":").map(Number);
      const [th = 0, tm = 0] = v.to.split(":").map(Number);
      expect(vars.w3).toBe(String(closedRangeCount(1, v.interval, fh * 60 + fm, th * 60 + tm)));
      expect(Number(vars.w3)).toBe(variantCount(v) + 1);
      expect((vars.answer ?? "").startsWith(`${vars.right}件です。`)).toBe(true);
    }
  });

  it("does not show the reads the 予想 counts on its figure", () => {
    for (const v of TSDB_VARIANTS) {
      const fig = tsdbSheetStage(v, "predict");
      expect(fig).not.toContain(`${variantCount(v)}件`);
      expect(fig).toContain("値の点は出ていません");
      expect(fig).toContain(rangeRule(v.to));
    }
  });

  it("marks a task done only in the state it asks for, in any order", () => {
    expect(tsdbSim([]).done).toEqual([]);
    const acts = [
      { action: "range", start: 0, stop: 24 },
      { action: "range", start: 13, stop: 14 },
      { action: "store", store: "latest" },
      { action: "store", store: "db" },
    ];
    expect(tsdbSim(acts).done).toEqual(["day", "hour", "latest"]);
    // A bad action is ignored (an imported log may hold anything).
    expect(tsdbSim([{ action: "range", start: 14, stop: 13 }]).startH).toBe(9);
    expect(moveRange(tsdbSim([]), "start", 1)).toBeNull();
    expect(moveRange(tsdbSim([]), "stop", 1)).toEqual({ start: 9, stop: 11 });
  });

  it("writes each task's text from the engine counts", () => {
    for (const k of TASKS) {
      const g = TASK_GOAL[k];
      expect(taskText(k).done.startsWith(`${queryCount(g.store, g.startH, g.stopH)}件でした。`)).toBe(true);
    }
  });

  it("states the same hour in the 確認 as the engine", () => {
    const c = parseDrillContent(read("7-1").sections);
    expect(CHECK_HOUR_COUNT).toBe(6);
    expect(c.check.statements.some((s) => s.text.includes(`${CHECK_HOUR_COUNT}件`))).toBe(true);
  });

  it("does not echo a 触る text in the 確認 answer (L-117)", () => {
    const c = parseDrillContent(read("7-1").sections);
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    const touch = tsdbSheetTouch();
    expect(touch).not.toContain("received_ts");
    expect(wrong).toContain("received_ts");
  });
});

describe("7-2 series", () => {
  it("counts series from the engine: per point, and more when a per-read item tells series apart", () => {
    expect(seriesWith()).toBe(2);
    expect(seriesWith("value")).toBe(STAGE_RECORDS.length);
    expect(seriesWith("measurement_id")).toBe(STAGE_RECORDS.length);
    expect(seriesWith("quality")).toBe(3);
    for (const k of RIGHT_TAGS) expect(seriesWith(k)).toBe(2);
    const day = sampleDayRecords([{ tag_name: "AHU-1.RA-T", unit: "℃" }], 10);
    expect(seriesCount(day, ["tag_name"])).toBe(1);
    expect(RENAMED_SERIES).toBe(2);
    expect(KEPT_SERIES).toBe(1);
  });

  it("offers more cards than picks; the last card is not the only one of its pick", () => {
    expect(CARDS.length).toBeGreaterThan(COLS.length);
    const last = CARDS.at(-1);
    expect(CARDS.slice(0, -1).some((c) => c.col === last?.col)).toBe(true);
    expect(CARDS.at(-1)?.key).not.toBe("measurement_id");
    // A card's face is a value as sent, not a hint about how it changes (L-056).
    for (const c of CARDS) expect(c.shown).not.toMatch(/ごと|違う|変わ|同じ/);
    for (const col of COLS) expect(CARDS.some((c) => c.col === col)).toBe(true);
  });

  it("counts only a pick for the card being asked, and does not tell the answer after a wrong one", () => {
    const first = CARDS[0];
    const wrongPick = COLS.find((c) => c !== first?.col);
    let p = seriesProgress([{ action: "sort", card: first?.key, pick: wrongPick }]);
    expect(p.sorted).toEqual([]);
    expect(p.last?.right).toBe(false);
    // Each card has its own hint after a wrong pick (judge 7-1・7-2 (2)-11), naming no card.
    expect(new Set(CARDS.map((c) => c.retry)).size).toBe(CARDS.length);
    for (const c of CARDS) for (const k of CARDS) expect(c.retry).not.toContain(k.key);
    p = seriesProgress([{ action: "sort", card: "value", pick: "read" }]);
    expect(p.sorted).toEqual([]);
    const all = CARDS.map((c) => ({ action: "sort", card: c.key, pick: c.col }));
    expect(seriesProgress(all).done).toBe(true);
  });

  it("takes every 予想 answer from the engine, and does not list the points on the figure", () => {
    expect(SERIES_VARIANTS.map((v) => seriesVars(v).right)).toEqual(["2", "3", "2"]);
    for (const v of SERIES_VARIANTS) {
      const fig = seriesSheetStage(v, "predict");
      for (const p of v.points) expect(fig).not.toContain(p);
    }
  });

  it("puts the notes shown after a pick under 「選んだあとに出る文」 in the sheet", () => {
    const sheet = seriesSheetTouch();
    const cut = sheet.indexOf("選んだあとに出る文");
    expect(cut).toBeGreaterThan(0);
    for (const c of CARDS) expect(sheet.indexOf(c.note)).toBeGreaterThan(cut);
    expect(sheet.indexOf(SERIES_DONE)).toBeGreaterThan(cut);
  });

  it("asks the 確認 about another design than the cards' notes (L-117)", () => {
    const c = parseDrillContent(read("7-2").sections);
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain(RENAMED_SUFFIX);
    for (const card of CARDS) expect(card.note).not.toContain(RENAMED_SUFFIX);
    expect(wrong).not.toContain("value");
    expect(c.check.explain).toContain(`${RENAMED_SERIES}本の系列`);
  });

  it("keeps the term's word out of the done text and says the documents' words after the term", () => {
    expect(SERIES_DONE).not.toContain("タグ");
    expect(SERIES_DONE).not.toContain("フィールド");
    expect(SERIES_DOC_WORDS).toContain("タグ");
    expect(SERIES_DOC_WORDS).toContain("ラベル");
    expect(FAILED_NOTE).toContain("quality");
    const md = readFileSync(new URL("../../../../content/units/7-2.md", import.meta.url), "utf8");
    expect(md).toContain(SORT_HINT);
  });
});
