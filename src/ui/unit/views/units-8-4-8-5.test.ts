import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES, checkTermInAsked, checkTermInConcepts } from "../../../content/checks";
import { concepts } from "../../../content/concepts";
import { findTerm, glossary } from "../../../core/glossary";
import {
  GUARDS,
  type GuardSet,
  PREDICT_FLOWS,
  PREDICT_RULES,
  stopAt,
  stoppedBy,
  TOUCH_FLOWS,
  TOUCH_RULES,
} from "../../../engine";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import {
  ALL_ON,
  CHECK_SCENE,
  GUARD_DONE,
  GUARD_WORDS,
  GUARDS_VARIANTS,
  guardsNote,
  guardsSheetStage,
  guardsSheetTouch,
  guardsTouch,
  guardsVars,
  predictGuards,
  predictOutcome,
  TOUCH_ATTEMPTS,
} from "./guards-variants";
import {
  CHECK_RULE,
  predictCount,
  SEGMENT_DONE,
  SEGMENT_VARIANTS,
  SEGMENT_WORDS,
  segmentNote,
  segmentSheetStage,
  segmentSheetTouch,
  segmentTouch,
  segmentVars,
  TIDY_NOTE,
  touchResult,
} from "./segment-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 8-4 (guards) and 8-5 (segment). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "8-4",
    sim: "guards",
    variants: GUARDS_VARIANTS,
    vars: (v: unknown) => guardsVars(v as never),
    done: GUARD_DONE,
    parts: ["最小権限", "least privilege"],
  },
  {
    id: "8-5",
    sim: "segment",
    variants: SEGMENT_VARIANTS,
    vars: (v: unknown) => segmentVars(v as never),
    done: SEGMENT_DONE,
    parts: ["ステートフル", "stateful", "Stateful"],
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

  it("has a 確認 whose wrong claim has no absolute words or lone reason, and both whole answers", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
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

/** Every number printed in a text (port numbers, counts, IPv4 octets). */
const numbersIn = (text: string) => [...text.matchAll(/\d+/g)].map((m) => Number(m[0]));

describe("8-4 guards", () => {
  const unit = read("8-4");
  const c = parseDrillContent(unit.sections);

  it("takes every 予想 answer from the engine; the learning versions stop somewhere else", () => {
    expect(GUARDS_VARIANTS.map((v) => predictOutcome(v))).toEqual(["device", "network", "device"]);
    // The holdout reaches the same answer from another machine with no 送り元の守り.
    expect(GUARDS_VARIANTS.map((v) => `${v.from}|${predictGuards(v).network}`)).toEqual([
      "gw-machine|true",
      "other-machine|true",
      "other-machine|false",
    ]);
    for (const v of GUARDS_VARIANTS) {
      const x = guardsVars(v);
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
      expect(x.answer?.startsWith(`答えは「${x.right}」です。`)).toBe(true);
      // The rule that decides it is on the figure (L-165・L-359): what each guard stops.
      const fig = guardsSheetStage(v, "predict");
      expect(fig).toContain("GW-1 のプログラムは SET を送らない");
      expect(fig).toContain(`送り元の守り: ${x.src}`);
      expect(fig).toContain(`合言葉に${x.perm}`);
    }
  });

  it("runs the 触る from the engine: each guard alone leaves a write through", () => {
    const writes = TOUCH_ATTEMPTS.filter((a) => a.op === "write");
    // With all three in place nothing is written, and no single guard covers every write.
    expect(writes.map((a) => stopAt(a, ALL_ON))).toEqual(["gateway", "device", "network", "network"]);
    for (const g of GUARDS) {
      const only = { gateway: false, network: false, device: false, [g]: true };
      expect(
        writes.some((a) => stopAt(a, only) === "written"),
        g,
      ).toBe(true);
    }
    expect(stoppedBy(TOUCH_ATTEMPTS[2] as never)).toEqual(["device"]);
    expect(stoppedBy(TOUCH_ATTEMPTS[4] as never)).toEqual(["network"]);
    // The read passes whatever is off.
    expect(stopAt(TOUCH_ATTEMPTS[0] as never, { gateway: false, network: false, device: false })).toBe(
      "read",
    );
    const t = guardsTouch([
      { action: "guard", guard: "gateway", on: false },
      { action: "guard", guard: "gateway", on: true },
      { action: "guard", guard: "network", on: false },
      { action: "guard", guard: "device", on: false },
    ]);
    expect(t.all).toBe(true);
    expect(t.guards).toEqual({ gateway: true, network: false, device: false });
    expect(guardsTouch([{ action: "guard", guard: "x", on: false }]).done).toEqual([]);
    expect(guardsNote({ ...ALL_ON, device: false })).toContain("書き換わるやりとりが1つ");
    expect(guardsNote(ALL_ON)).toContain("4つの書き込み");
    // The done text says which guards left a write through when taken off alone.
    const through = (k: (typeof GUARDS)[number]) =>
      writes.filter((a) => stopAt(a, { ...ALL_ON, [k]: false }) === "written").length;
    expect(GUARDS.map(through)).toEqual([0, 1, 1]);
    expect(GUARD_DONE).toContain("送り元か相手の機器の守りを外すと");
  });

  it("asks the 確認 on another device than the 予想 and the 触る (L-317)", () => {
    const sheet = guardsSheetTouch();
    expect(sheet).not.toContain("R-1");
    expect(c.check.asked).toContain("R-1");
    for (const v of GUARDS_VARIANTS) expect(guardsSheetStage(v, "predict")).not.toContain("R-1");
    expect(sheet).not.toContain("管理者のままにします");
  });

  it("keeps the words before the notes on the sheet", () => {
    const sheet = guardsSheetTouch();
    const cut = sheet.indexOf("選んだあとに出る文");
    expect(cut).toBeGreaterThan(0);
    expect(sheet.indexOf(guardsNote({ ...ALL_ON, network: false }))).toBeGreaterThan(cut);
    for (const [w] of GUARD_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});

describe("8-5 segment", () => {
  const unit = read("8-5");
  const c = parseDrillContent(unit.sections);

  it("takes every 予想 answer from the engine; the misreadings are one off either way", () => {
    expect(SEGMENT_VARIANTS.map((v) => predictCount(v))).toEqual([3, 4, 2]);
    expect(PREDICT_FLOWS).toHaveLength(5);
    for (const v of SEGMENT_VARIANTS) {
      const x = segmentVars(v);
      const n = predictCount(v);
      expect([x.w1, x.right, x.w2]).toEqual([String(n - 1), String(n), String(n + 1)]);
      expect(x.answer?.startsWith(`${n}つです。`)).toBe(true);
      const fig = segmentSheetStage(v, "predict");
      // The deciding rules are on the figure (L-165・L-359).
      expect(fig).toContain("ほかは止める");
      expect(fig).toContain("通した通信への返事は、規則に書かなくても通す");
      expect(fig).toContain("同じネットの中は境目を通らない");
      // The answer is none of the numbers shown in the question or the figure (2-7/2-8 review).
      const shown = numbersIn(`${fig}\n${fill(c.predict.question, x)}`);
      expect(shown, v.id).not.toContain(n);
    }
  });

  it("uses 予想 values that differ from 8-4's and from the 触る's flows count (L-300・L-306)", () => {
    expect(TOUCH_FLOWS).toHaveLength(7);
    for (const v of SEGMENT_VARIANTS) expect(predictCount(v)).not.toBe(TOUCH_FLOWS.length);
    expect(segmentSheetTouch()).not.toMatch(/届く(通信)?は\s*\d/);
  });

  it("runs the 触る from the engine: replies come back without a line, the same network never meets the firewall", () => {
    expect(touchResult("t2", [])).toBe("denied");
    expect(touchResult("t2", ["out443"])).toBe("reply");
    expect(touchResult("t3", [])).toBe("same-net");
    expect(touchResult("t5", ["pc22"])).toBe("denied");
    expect(touchResult("t5", ["net22"])).toBe("rule");
    expect(touchResult("t7", ["office502"])).toBe("denied");
    const t = segmentTouch([
      { action: "rule", rule: "out443", on: true },
      { action: "rule", rule: "pc22", on: true },
      { action: "rule", rule: "office502", on: true },
      { action: "rule", rule: "office502", on: false },
    ]);
    expect(t.done).toEqual(["send", "maint", "inbound", "tidy"]);
    expect(t.all).toBe(true);
    // Tidy needs an inbound line tried first.
    expect(
      segmentTouch([
        { action: "rule", rule: "out443", on: true },
        { action: "rule", rule: "pc22", on: true },
      ]).done,
    ).toEqual(["send", "maint"]);
    expect(segmentNote([])).toContain("境目をまたぐ通信は止まります");
  });

  it("asks the 確認 about AHU-1, which neither the 予想 nor the 触る shows (L-317)", () => {
    const sheet = segmentSheetTouch();
    expect(sheet).not.toContain("AHU-1");
    expect(sheet).not.toContain("47808");
    for (const v of SEGMENT_VARIANTS) expect(segmentSheetStage(v, "predict")).not.toContain("AHU-1");
    expect(c.check.asked).toContain("AHU-1");
  });

  it("keeps the words before the notes on the sheet", () => {
    const sheet = segmentSheetTouch();
    const cut = sheet.indexOf("選んだあとに出る文");
    expect(cut).toBeGreaterThan(0);
    expect(sheet.indexOf(segmentNote(["net22"]))).toBeGreaterThan(cut);
    for (const [w] of SEGMENT_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});

describe("8-5 tidy state (judge item 7)", () => {
  it("says so under the list only when just the send and maintenance lines are on", () => {
    expect(segmentNote(["out443", "pc22"])).toContain(TIDY_NOTE);
    expect(segmentNote(["out443", "pc22", "net22"])).not.toContain(TIDY_NOTE);
    expect(segmentNote(["out443"])).not.toContain(TIDY_NOTE);
    expect(segmentSheetTouch()).toContain(TIDY_NOTE);
  });
});

describe("確認 scenes differ from every 予想 version and 触る row (L-117・L-317)", () => {
  const key = (from: string, user: string, g: GuardSet) =>
    `${from}|${user}|${GUARDS.map((k) => (g[k] ? 1 : 0)).join("")}`;
  const check = key(CHECK_SCENE.attempt.from, CHECK_SCENE.attempt.user, CHECK_SCENE.guards);

  it("8-4: the R-1 scene is no 予想 version", () => {
    for (const v of GUARDS_VARIANTS) expect(key(v.from, "gateway", predictGuards(v))).not.toBe(check);
  });

  it("8-4: the R-1 scene is no 触る row with all guards or one guard taken off", () => {
    const sets: GuardSet[] = [ALL_ON, ...GUARDS.map((k) => ({ ...ALL_ON, [k]: false }))];
    for (const a of TOUCH_ATTEMPTS.filter((x) => x.op === "write"))
      for (const g of sets) expect(key(a.from, a.user, g)).not.toBe(check);
    expect(stopAt(CHECK_SCENE.attempt, CHECK_SCENE.guards)).toBe("written");
  });

  it("8-5: no 予想 or 触る line goes to the 確認 line's destination and number", () => {
    const lines = [...Object.values(PREDICT_RULES), ...TOUCH_RULES];
    for (const r of lines) expect(`${r.to}:${r.port}`).not.toBe(`${CHECK_RULE.to}:${CHECK_RULE.port}`);
    for (const f of [...PREDICT_FLOWS, ...TOUCH_FLOWS]) expect(f.port).not.toBe(CHECK_RULE.port);
  });
});
