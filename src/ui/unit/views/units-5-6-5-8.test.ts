import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES, checkTermInAsked, checkTermInConcepts } from "../../../content/checks";
import { concepts } from "../../../content/concepts";
import { findTerm, glossary } from "../../../core/glossary";
import { bacnetQuality, hhmm, uaQuality, uaValue, windowReads, withRangeCheck } from "../../../engine";
import { getUnitView } from "../registry";
import {
  CHECK_OFFSET,
  CLEARED,
  CLOCK_DONE,
  CLOCK_VARIANTS,
  CLOCK_WORDS,
  clockNote,
  clockSheetStage,
  clockSheetTouch,
  clockTouch,
  clockVars,
  FALLS,
  OFFSETS,
  rowsFor,
  shownGap,
} from "./clock-variants";
import { parseDrillContent } from "./drill/content";
import {
  ROWS,
  rowQuality,
  STATUS_DONE,
  STATUS_VARIANTS,
  STATUS_WORDS,
  sentNow,
  statusNote,
  statusSheetStage,
  statusSheetTouch,
  statusTouch,
  statusVars,
  TASK_ROWS,
  TOUCH_BITS,
} from "./statusmap-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 5-6 (clock) and 5-8 (statusmap). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "5-6",
    sim: "clock",
    variants: CLOCK_VARIANTS,
    vars: (v: unknown) => clockVars(v as never),
    done: CLOCK_DONE,
    parts: ["NTP", "Network Time"],
  },
  {
    id: "5-8",
    sim: "statusmap",
    variants: STATUS_VARIANTS,
    vars: (v: unknown) => statusVars(v as never),
    done: STATUS_DONE,
    parts: ["Status_Flags", "Status Flags", "StatusFlags", "ステータスフラグ"],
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

  it("keeps the term word out of the mentor note, which the 用語 screen opens before the answer (L-257)", () => {
    const word = findTerm(unit.term_id ?? "")?.word.ja ?? "";
    expect(word).not.toBe("");
    expect((unit.mentor_note ?? "").toLowerCase()).not.toContain(word.toLowerCase());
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
      const answer = fill(c.predict.answer, vars(v));
      expect(answer).not.toMatch(/\{\w+\}/);
      for (const sentence of answer.split("。").filter((t) => t !== ""))
        expect(sentence, v.id).toMatch(/(です|ます|ましょう)$/);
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

  it("names the term after the pick, uses the word once in the 確認 beside a distractor, and never on 触る (L-055・L-166・L-358)", () => {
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
    // The one sentence with the word lists every distractor in the same role (L-358).
    const sentence = c.check.explain.split("。").find((s) => s.includes(c.term.word)) ?? "";
    for (const d of wrongs) expect(sentence, d).toContain(d);
    for (const d of wrongs) {
      expect(touch, d).not.toContain(d);
      expect(done, d).not.toContain(d);
      expect(ANSWERED_BEFORE, d).not.toContain(d);
      expect(d).not.toMatch(/[（(]/);
      for (const r of unit.requires ?? []) expect(concepts.find((x) => x.id === r)?.name, d).not.toContain(d);
    }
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

describe("5-6 clock", () => {
  const unit = read("5-6");
  const c = parseDrillContent(unit.sections);

  it("takes every 予想 answer from the engine; the misreadings are the options", () => {
    expect(CLOCK_VARIANTS.map((v) => clockVars(v).right)).toEqual([
      "故障が2分あと",
      "故障が6分前",
      "故障が4分あと",
    ]);
    for (const v of CLOCK_VARIANTS) {
      const x = clockVars(v);
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
      // w1 ignores the clock; w2 turns the offset the wrong way.
      expect(x.w1).toBe("故障が2分前");
      expect(x.answer?.startsWith(`${x.right}です。`)).toBe(true);
      // The rule that decides it is on the figure (L-165・L-359).
      expect(clockSheetStage(v, "predict")).toContain("自分の時計で付ける");
      expect(clockSheetStage(v, "predict")).toContain("DB の画面は gateway_ts の順に並べて見せる");
    }
  });

  it("keeps the 触る's numbers off the 予想's answers (L-306)", () => {
    const touchGaps = OFFSETS.map((o) => shownGap(o));
    expect(touchGaps).toEqual([7, 5, 3, 1, -1]);
    for (const v of CLOCK_VARIANTS) {
      const n = Number((clockVars(v).right ?? "").match(/\d+/)?.[0]);
      expect(touchGaps.map(Math.abs)).not.toContain(n);
    }
  });

  it("runs the 触る from the engine: GW-2 4 minutes ahead puts the fault after the fall", () => {
    const order = (off: number) => rowsFor(off).map((r) => `${r.gw}@${r.realMin}`);
    const k = (r: typeof CLEARED) => `${r.gw}@${r.realMin}`;
    expect(order(0).indexOf(k(CLEARED))).toBeLessThan(order(0).indexOf(k(FALLS)));
    expect(order(4).indexOf(k(CLEARED))).toBeGreaterThan(order(4).indexOf(k(FALLS)));
    // Each gateway's own rows keep their order whatever the clock.
    for (const off of OFFSETS)
      for (const gw of ["GW-1", "GW-2"]) {
        const own = rowsFor(off).filter((r) => r.gw === gw);
        expect(own.map((r) => r.realMin)).toEqual([...own.map((r) => r.realMin)].sort((a, b) => a - b));
      }
    expect(clockNote(4)).toContain("後ろに並び");
    expect(clockNote(4)).toContain("received_ts より4分あと");
    expect(clockNote(-4)).toContain("received_ts より4分前");
    const t = clockTouch([
      { action: "offset", off: 4 },
      { action: "offset", off: -4 },
      { action: "offset", off: 0 },
    ]);
    expect(t.all).toBe(true);
    expect(clockTouch([{ action: "offset", off: 0 }]).done).toEqual([]);
    expect(clockTouch([{ action: "offset", off: 3 }]).done).toEqual([]);
  });

  it("asks the 確認 about a time window with one gateway, which 触る never shows (L-117)", () => {
    const w = windowReads(13 * 60, 14 * 60, CHECK_OFFSET);
    expect(w.count).toBe(60);
    expect(`${hhmm(w.firstReal)}〜${hhmm(w.lastReal)}`).toBe("12:55〜13:54");
    expect(c.check.explain).toContain("12:55〜13:54");
    expect(c.check.fix).toContain("12:55〜13:54");
    const sheet = clockSheetTouch();
    expect(sheet).not.toContain("平均");
    expect(sheet).not.toContain("区間");
  });

  it("keeps the words before the notes on the sheet", () => {
    const sheet = clockSheetTouch();
    const cut = sheet.indexOf("ためしたあとに出る表と文");
    expect(cut).toBeGreaterThan(0);
    expect(sheet.indexOf(clockNote(4))).toBeGreaterThan(cut);
    for (const [w] of CLOCK_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});

describe("5-8 statusmap", () => {
  const unit = read("5-8");
  const c = parseDrillContent(unit.sections);

  it("takes every 予想 answer from the engine; the near-misses are options", () => {
    expect(STATUS_VARIANTS.map((v) => statusVars(v).right)).toEqual(["bad", "uncertain", "bad"]);
    for (const v of STATUS_VARIANTS) {
      const x = statusVars(v);
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
      expect(x.answer?.startsWith(`${x.right} です。`)).toBe(true);
      const fig = statusSheetStage(v, "predict");
      // The figure gives the mark's meaning and what each quality means (L-165・L-359) ...
      expect(fig).toContain("bad＝使えない");
      expect(fig).toContain(x.flag ?? "");
      // ... and never the fourth bit the 確認 is about.
      expect(fig).not.toContain("OUT_OF_SERVICE");
      expect(fig).not.toContain("Out_Of_Service");
    }
  });

  it("maps the marks as the product does (mapping.py _quality_for)", () => {
    expect(bacnetQuality([])).toBe("good");
    expect(bacnetQuality(["fault"])).toBe("bad");
    expect(bacnetQuality(["overridden"])).toBe("uncertain");
    expect(bacnetQuality(["in_alarm"])).toBe("uncertain");
    expect(bacnetQuality(["in_alarm", "fault"])).toBe("bad");
    expect(bacnetQuality(["out_of_service"])).toBe("uncertain");
    expect(bacnetQuality(["fault"], false)).toBe("comm_error");
    expect(withRangeCheck(bacnetQuality(["out_of_service"]), 24.0, 0, 50)).toBe("uncertain");
    expect(uaQuality("bad")).toBe("bad");
    expect(uaQuality(null)).toBe("comm_error");
    expect(uaValue(7.4, "bad")).toBeNull();
    expect(uaValue(7.4, "uncertain")).toBe(7.4);
    expect(sentNow("bac", ["fault"], "good")).toEqual({ value: 24.3, quality: "bad" });
    expect(ROWS.map((r) => rowQuality(r.id))).toEqual([
      "good",
      "uncertain",
      "bad",
      "uncertain",
      "bad",
      "good",
      "uncertain",
      "bad",
    ]);
  });

  it("fills the table as each state is seen", () => {
    const all = statusTouch([
      { action: "bit", bit: "in_alarm", on: true },
      { action: "bit", bit: "fault", on: true },
      { action: "bit", bit: "in_alarm", on: false },
      { action: "bit", bit: "fault", on: false },
      { action: "bit", bit: "overridden", on: true },
      { action: "ua", cls: "uncertain" },
      { action: "ua", cls: "bad" },
    ]);
    expect(all.seen).toEqual(["in_alarm", "fault_plus", "fault", "overridden", "ua_uncertain", "ua_bad"]);
    expect(all.all).toBe(true);
    expect(TASK_ROWS).toHaveLength(6);
    expect(statusTouch([{ action: "bit", bit: "out_of_service", on: true }]).bits).toEqual([]);
  });

  it("asks the 確認 about the fourth bit, which 触る never switches (L-117)", () => {
    expect(TOUCH_BITS as readonly string[]).not.toContain("out_of_service");
    const sheet = statusSheetTouch();
    expect(sheet).not.toMatch(/OUT_OF_SERVICE[^。]*uncertain/);
    expect(sheet).not.toContain("範囲");
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("good");
    expect(c.check.asked).toContain("24.0");
  });

  it("keeps the words before the notes on the sheet", () => {
    const sheet = statusSheetTouch();
    const cut = sheet.indexOf("ためしたあとに出る表示と文");
    expect(cut).toBeGreaterThan(0);
    expect(sheet.indexOf(statusNote("bac", ["fault"], "good"))).toBeGreaterThan(cut);
    for (const [w] of STATUS_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});
