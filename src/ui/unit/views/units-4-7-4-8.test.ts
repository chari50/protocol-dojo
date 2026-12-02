import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES, checkTermInConcepts } from "../../../content/checks";
import { concepts } from "../../../content/concepts";
import { findTerm, glossary } from "../../../core/glossary";
import { COUNTER32_MAX, fToC, usableDelta, wrapDelta } from "../../../engine";
import { getUnitView } from "../registry";
import {
  COUNTER_DONE,
  COUNTER_VARIANTS,
  COUNTER_WORDS,
  TASKS as CT_TASKS,
  canReboot,
  counterSheetStage,
  counterSheetTouch,
  counterSim,
  counterVars,
  MAX_ROWS,
  PM9_MAX,
  REBOOT_VALUE,
  rowNote,
} from "./counter-variants";
import { parseDrillContent } from "./drill/content";
import {
  ENGUNITS_DONE,
  ENGUNITS_VARIANTS,
  ENGUNITS_WORDS,
  TASKS as EU_TASKS,
  engUnitsSheetStage,
  engUnitsSheetTouch,
  engUnitsSim,
  engUnitsVars,
  feedback,
  kwHour,
  predictNumbers,
} from "./engunits-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 4-7 (engunits) and 4-8 (counter). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "4-7",
    sim: "engunits",
    variants: ENGUNITS_VARIANTS,
    vars: (v: unknown) => engUnitsVars(v as never),
    stage: (v: unknown, step: "predict" | "check") => engUnitsSheetStage(v as never, step),
    done: ENGUNITS_DONE,
    /** The term's word: kept off the whole 触る screen and its parts (L-055・L-166・L-296). */
    parts: ["工学単位", "工学"],
  },
  {
    id: "4-8",
    sim: "counter",
    variants: COUNTER_VARIANTS,
    vars: (v: unknown) => counterVars(v as never),
    stage: (v: unknown, step: "predict" | "check") => counterSheetStage(v as never, step),
    done: COUNTER_DONE,
    parts: ["積算値", "積算"],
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

describe.each(UNITS)("unit $id", ({ id, sim, variants, vars, stage, done, parts }) => {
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

  it("asks a 予想 whose answer differs between the versions, and not in the title or goal", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    const answers = variants.map((v) => fill(c.predict.options.find((o) => o.correct)?.text ?? "", vars(v)));
    expect(new Set(answers).size).toBe(answers.length);
    for (const a of answers)
      for (const text of [unit.title, unit.goal, unit.can_do])
        expect(text).not.toContain(a.replace(/ kWh|℃/, ""));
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
    expect(c.term.name.startsWith(`これを${c.term.word}と呼びます。`)).toBe(true);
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
      expect(c.check.asked).not.toContain(w);
    }
    const check = unit.sections.確認 ?? "";
    expect(check.split(c.term.word).length - 1).toBe(1);
    expect(c.check.explain).toContain(c.term.word);
    expect(check).not.toMatch(new RegExp(`${c.term.word}[）)]`));
    expect(check).not.toMatch(new RegExp(`[（(]${c.term.word}`));
    for (const v of variants)
      for (const step of ["predict", "check"] as const) expect(stage(v, step)).not.toContain(c.term.word);
    // L-157: distractors are no glossary word, not defined on screen, not in concepts.json.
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
    for (const v of variants) {
      const before = `${fill(c.predict.answer, vars(v))}\n${unit.sections.確認}`;
      for (const d of wrongs) expect(before.split(d).length - 1, d).toBe(1);
    }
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
    for (const cid of [...(unit.teaches ?? []), ...(unit.deepens ?? [])]) {
      const x = concepts.find((k) => k.id === cid);
      for (const w of parts) {
        expect(x?.name).not.toContain(w);
        expect(x?.short).not.toContain(w);
        expect(JSON.stringify(x?.aliases ?? {})).not.toContain(w);
      }
    }
  });

  it("has no number followed by 件 or 日 in the title, goal or can_do (L-094), and says 返事 nowhere (L-044)", () => {
    for (const t of [unit.title, unit.goal, unit.can_do]) expect(t).not.toMatch(/\d+\s*[件日]/);
    const all = [...Object.values(unit.sections), done, touch].join("\n");
    expect(all).not.toContain("返事");
    expect(unit.mentor_note?.length ?? 0).toBeLessThanOrEqual(200);
  });

  it("keeps the words before the notes on the touch sheet", () => {
    const cut = touch.indexOf("ためしたあとに出る文");
    expect(cut).toBeGreaterThan(0);
    const words = sim === "engunits" ? ENGUNITS_WORDS : COUNTER_WORDS;
    for (const [w] of words) expect(touch.indexOf(w)).toBeLessThan(cut);
    const tasks = sim === "engunits" ? EU_TASKS : CT_TASKS;
    for (const t of tasks) expect(touch.lastIndexOf(t.doneText)).toBeGreaterThan(cut);
  });
});

describe("4-7 engunits", () => {
  const unit = read("4-7");
  const c = parseDrillContent(unit.sections);

  it("takes the 予想 answer from the engine; the near misses are the other unit and ×5÷9 forgotten", () => {
    expect(ENGUNITS_VARIANTS.map((v) => predictNumbers(v).right)).toEqual([-5, 77, 10]);
    expect(ENGUNITS_VARIANTS.map((v) => predictNumbers(v).w1)).toEqual([23, 25, 50]);
    expect(ENGUNITS_VARIANTS.map((v) => predictNumbers(v).w2)).toEqual([-9, 45, 18]);
    // Version b keeps the number (degC) and the others convert it: the answers differ in kind.
    const [a, b] = ENGUNITS_VARIANTS;
    expect(a && predictNumbers(a).right).not.toBe(a?.value);
    expect(b && predictNumbers(b).right).toBe(b?.value);
    // The deciding rule (the formula, which unit is converted) is on the 予想 figure (L-165).
    for (const v of ENGUNITS_VARIANTS) {
      const fig = engUnitsSheetStage(v, "predict");
      expect(fig).toContain("(値 − 32) × 5 ÷ 9");
      expect(fig).toContain(v.unit);
      expect(fig).not.toContain(engUnitsVars(v).right ?? "");
    }
    // 4-6's 予想 numbers are not reused (L-300).
    for (const v of ENGUNITS_VARIANTS) expect([65521, 235, 65486]).not.toContain(v.value);
  });

  it("marks a task done only in the state it asks for", () => {
    expect(engUnitsSim([]).done).toBe(false);
    const back = [
      { action: "unit", point: "ra", to: "degC" },
      { action: "unit", point: "kw", to: "kW" },
    ];
    expect(engUnitsSim(back).tasks.back).toBe(false);
    const all = [
      { action: "unit", point: "ra", to: "degF" },
      { action: "point", to: "kw" },
      { action: "unit", point: "kw", to: "kWh" },
      ...back,
    ];
    expect(engUnitsSim(all).done).toBe(true);
    expect(engUnitsSim(all.slice(0, 3)).tasks).toEqual({ degf: true, kwh: true, back: false });
    expect(kwHour("kW")).toBe(45);
    expect(kwHour("kWh")).toBe(2700);
    expect(feedback("ra", "degF")).toContain(`${fToC(26) < 0 ? "−" : ""}${Math.abs(fToC(26)).toFixed(1)}℃`);
  });

  it("asks the 確認 about a day of minute readings, which 触る shows for an hour (L-117)", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("1日分足して");
    expect(c.check.asked).toContain("1440回");
    expect(engUnitsSheetTouch()).not.toContain("1440");
    expect(c.check.explain).toContain("0.75 kWh");
  });
});

describe("4-8 counter", () => {
  const unit = read("4-8");
  const c = parseDrillContent(unit.sections);

  it("takes the 予想 answer from the engine: one turn of PM-9 is max + 1 values", () => {
    for (const v of COUNTER_VARIANTS) {
      const x = counterVars(v);
      expect(x.right).toBe(String(wrapDelta(v.prev, v.cur, PM9_MAX)));
      expect(Number(x.w1)).toBe(Number(x.right) - 1);
      expect(x.w2).toBe(String(v.cur));
      expect(x.answer?.startsWith(`${x.right} kWh です。`)).toBe(true);
      const fig = counterSheetStage(v, "predict");
      expect(fig).toContain(`${PM9_MAX} の次は 0 に戻る`);
      expect(fig).toContain("止まらずに動いていた");
    }
    expect(COUNTER_VARIANTS.map((v) => counterVars(v).right)).toEqual(["25", "21", "42"]);
    // 触る's PM-9 hour is not a 予想 answer (L-143).
    const touch = counterSim([1, 2, 3].map(() => ({ action: "hour", meter: "pm9" })));
    const wrapRow = touch.pm9.find((r) => r.kind === "wrap");
    expect(wrapRow && wrapDelta(999982, wrapRow.value, PM9_MAX)).toBe(26);
  });

  it("tells a wrap from a restart only by sysUpTime, and offers the restart after the wrap", () => {
    expect(counterSim([]).done).toBe(false);
    expect(counterSim([{ action: "reboot" }]).tasks.reboot).toBe(false);
    const all = [
      { action: "hour", meter: "pm9" },
      { action: "hour", meter: "pm9" },
      { action: "hour", meter: "pm9" },
      { action: "hour", meter: "ups" },
      { action: "hour", meter: "ups" },
      { action: "reboot" },
    ];
    const sim = counterSim(all);
    expect(sim.done).toBe(true);
    expect(canReboot(sim)).toBe(false);
    const [, , wrap, reboot] = sim.ups;
    expect(wrap?.kind).toBe("wrap");
    expect(reboot?.kind).toBe("reboot");
    // Both differences are negative; only sysUpTime tells them apart.
    expect(wrap?.diff).toBeLessThan(0);
    expect(reboot?.diff).toBeLessThan(0);
    expect(reboot?.value).toBe(REBOOT_VALUE);
    const r = (x?: { value: number; uptime?: number }) => ({ value: x?.value ?? 0, uptime: x?.uptime ?? 0 });
    expect(usableDelta(r(sim.ups[1]), r(wrap), COUNTER32_MAX)).toBe(240000);
    expect(usableDelta(r(wrap), r(reboot), COUNTER32_MAX)).toBeNull();
    expect(rowNote("ups", sim.ups)).toContain("戻りました");
    expect(rowNote("ups", sim.ups)).not.toContain("4294967296");
  });

  it("keeps a restart working after many hours: old rows are dropped, not new steps", () => {
    const hours = (meter: string, n: number) => Array.from({ length: n }, () => ({ action: "hour", meter }));
    const sim = counterSim([
      ...hours("ups", MAX_ROWS + 5),
      ...hours("pm9", MAX_ROWS + 5),
      { action: "reboot" },
    ]);
    expect(sim.ups).toHaveLength(MAX_ROWS);
    expect(sim.pm9).toHaveLength(MAX_ROWS);
    expect(sim.ups.at(-1)?.kind).toBe("reboot");
    expect(sim.tasks).toEqual({ pmwrap: true, upswrap: true, reboot: true });
    expect(sim.done).toBe(true);
    expect(canReboot(sim)).toBe(false);
    // The clock goes round: 09:00 + 30 hours is 15:00, and every time stays a real hour.
    expect(sim.ups.at(-1)?.time).toBe("15:00");
    for (const r of [...sim.ups, ...sim.pm9]) expect(Number(r.time.slice(0, 2))).toBeLessThan(24);
    // Hours after the cap still advance the meter.
    const more = counterSim(hours("pm9", MAX_ROWS + 1));
    const last = more.pm9.at(-1);
    const prev = more.pm9.at(-2);
    expect(last && prev ? wrapDelta(prev.value, last.value, PM9_MAX) : 0).toBe(26);
  });

  it("asks the 確認 about 5-minute reads with a new true option (差がプラスでも)", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("4294967296 を足し");
    expect(c.check.statements.some((s) => !s.correct && s.text.includes("差がプラスでも"))).toBe(true);
    expect(counterSheetTouch()).not.toContain("差がプラスでも");
    expect(counterSheetTouch()).not.toContain("5分");
  });
});
