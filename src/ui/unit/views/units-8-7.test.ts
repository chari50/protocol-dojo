import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES, unitOrder } from "../../../content/checks";
import { units } from "../../../content/load";
import { findTerm, glossary } from "../../../core/glossary";
import { auditDoc, auditErrors, auditFunctionCode, auditOk, auditSent } from "../../../engine";
import { reviewQuestion } from "../../review/questions";
import { getUnitView } from "../registry";
import { AUDIT_REVIEW_FACTS } from "./audit-review";
import {
  AUDIT_DONE,
  AUDIT_VARIANTS,
  AUDIT_WORDS,
  auditSheetStage,
  auditSheetTouch,
  auditSim,
  auditVars,
  CHECK_FACTS,
  lineOk,
  lineResult,
  PARTS,
  partErrors,
  partSummary,
  predictFacts,
  predictItems,
  predictNumbers,
} from "./audit-variants";
import { parseDrillContent, parseReviewSection } from "./drill/content";
import { reviewedIds } from "./drill/review";
import { fill } from "./wordorder-content";
import "./index";

/** Unit 8-7 (audit): a capstone with no new word. */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const unit = read("8-7");
const c = parseDrillContent(unit.sections);
const touch = getUnitView("audit")?.sheetTouch?.(unit, []) ?? "";
const numbersIn = (text: string) => (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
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
/**
 * The six things the curriculum's C table lists, as review cards with the earlier unit of each.
 * Each card is named by what is done (読む表の指定), not by its word (機能コード), so its label
 * does not give the word away before it is opened (L-394・L-401; drill/review.test.tsx checks
 * every piece of each word).
 */
const CHECKLIST: readonly [string, string][] = [
  ["読む表の指定", "3-2"],
  ["資料の番号の直し方", "3-3"],
  ["読んだ数の直し方", "4-2"],
  ["値に付ける時刻", "5-2"],
  ["機器を変える要求の見分け", "8-3"],
  ["秘密情報の置き場所", "8-2"],
];
/** The earlier units of 触る's errors: the C table's things but 倍率 (asked in 予想 and 確認), and 6-1's certificate check. */
const TOUCH_ERROR_UNITS = ["3-2", "3-3", "5-2", "8-3", "8-2", "6-1"];

describe("unit 8-7 audit", () => {
  it("is a required practice unit with its view, the sheet texts and one holdout", () => {
    expect(unit.sim).toBe("audit");
    expect(unit.level).toBe("practice");
    expect(unit.required).toBe(true);
    expect(unit.claim_noun).toBe("設計");
    expect(unit.teaches).toEqual([]);
    const view = getUnitView("audit");
    expect(view?.sheetStage?.(unit, [], "predict")).toMatch(/^画面の図/);
    expect(view?.sheetStage?.(unit, [], "check")).toMatch(/^画面の図/);
    expect(view?.sheetAfterTerm).toBeDefined();
    expect(unit.variants?.map((v) => v.id)).toEqual(AUDIT_VARIANTS.map((v) => v.id));
    expect(AUDIT_VARIANTS.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("asks a 予想 whose answer comes from the engine, differs by version and from every number shown", () => {
    expect(AUDIT_VARIANTS.map((v) => predictNumbers(v).right)).toEqual([1, 2, 3]);
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    for (const v of AUDIT_VARIANTS) {
      const x = auditVars(v);
      const n = predictNumbers(v);
      expect(n.right).toBe(auditErrors(predictItems(v).map((i) => [i])));
      // The near misses: one missed, one right setting marked too (L-327・L-383).
      expect(n.w1).toBe(n.right - 1);
      expect(Math.abs(n.w2 - n.right)).toBeGreaterThanOrEqual(1);
      const opts = c.predict.options.map((o) => fill(o.text, x));
      expect(new Set(opts).size).toBe(opts.length);
      for (const o of opts) expect(o).not.toMatch(/\{\w+\}/);
      expect([...fill(c.predict.question, x)].length).toBeLessThanOrEqual(40);
      // L-268・L-371: the answer is no number on the figure or in the question.
      const shown = numbersIn(`${auditSheetStage(v, "predict")}\n${fill(c.predict.question, x)}`);
      expect(shown, x.right).not.toContain(n.right);
      expect(x.answer?.startsWith(`${x.right}です。`)).toBe(true);
      expect(x.answer).toMatch(/しましょう。$/);
      // The deciding rule (compare with the document) is on the figure and in the question (L-165).
      expect(predictFacts(v)[0]).toMatch(/^資料: /);
      expect(c.predict.question).toContain("資料と比べて");
      for (const t of [unit.title, unit.goal, unit.can_do]) expect(t).not.toContain(x.right ?? "");
    }
    // The answer's numbers are the engine's.
    const a = AUDIT_VARIANTS[0];
    if (a) expect(auditVars(a).answer).toContain(`0から数えて ${auditDoc(a.doc).address} `);
  });

  it("checks AHU-5's design in three parts, each error from a required unit before 8-7", () => {
    expect(PARTS).toHaveLength(3);
    // L-393: the parts' error counts differ, so a checked part says nothing about the next one.
    const counts = PARTS.map(partErrors);
    expect(counts).toEqual([2, 1, 3]);
    expect(new Set(counts).size).toBeGreaterThan(1);
    for (const p of PARTS) {
      expect(p.lines.filter((l) => !lineOk(l))).toHaveLength(partErrors(p));
      expect(p.lines.some(lineOk)).toBe(true);
      for (const l of p.lines) {
        const from = units.find((u) => u.id === l.ref.unit);
        expect(from?.required, l.ref.unit).toBe(true);
        expect(unitOrder(l.ref.unit)).toBeLessThan(unitOrder("8-7"));
        const own = [...(from?.teaches ?? []), ...(from?.deepens ?? []), ...(from?.introduces ?? [])];
        expect(own, l.ref.unit).toContain(l.ref.concept);
        if (!lineOk(l)) expect(unit.requires).toContain(l.ref.concept);
      }
    }
    // Each error on 触る is one earlier unit's rule; 倍率 is asked in 予想 and 確認.
    const errorUnits = PARTS.flatMap((p) => p.lines.filter((l) => !lineOk(l)).map((l) => l.ref.unit));
    expect([...errorUnits].sort()).toEqual([...TOUCH_ERROR_UNITS].sort());
    expect(c.check.statements.find((st) => st.correct)?.text).toContain("scale 列");
    // L-393: no two settings of part 1 give the same address (a repeated number hints which is wrong).
    const addrs = (PARTS[0]?.lines ?? []).flatMap((l) =>
      l.items.flatMap((i) => (i.kind === "address" ? [i.address] : [])),
    );
    expect(new Set(addrs).size).toBe(addrs.length);
    // The AHU-5 document's numbers are not next to each other, so address 12 reads no listed point.
    expect(touch).toContain("1つ後ろの 30013（資料にない点）");
    expect(touch).not.toContain("- 還気温度: 入力レジスタ 30013");
    expect(touch).toContain(`address 列は0から数えるので ${auditDoc("30012").address} です`);
    expect(touch).toContain(`機能コード ${String(auditFunctionCode("30012")).padStart(2, "0")} で読みます`);
    expect(touch).toContain(`読んだ数 162 は ${auditSent(162, 0.1)} ℃`);
    expect(touch).toContain(`0から数えると ${auditDoc("30015").address} です`);
    expect(touch).toContain("verify_tls: false");
    // The address word's example is not an answer on 触る (30001 → 0).
    expect(AUDIT_WORDS.find(([w]) => w === "address 列")?.[1]).toContain(
      `30001 なら ${auditDoc("30001").address}`,
    );
    // The sheet says the part's count is shown only after checking, and how many were caught is filled in.
    expect(touch).toContain("押すまで、段の誤りの数は出ない");
    expect(touch).not.toContain("印の数による");
    expect(auditOk({ kind: "tls", verify: false })).toBe(false);
    // The 7th thing checked (6-1's certificate check) is named where the unit sums up (L-405).
    expect(AUDIT_DONE).toContain("証明書の確認");
    expect(c.check.explain).toContain("証明書の確認");
    // A wrong table reads the holding registers at the same address; no register number is claimed.
    expect(touch).toContain("機能コード 03 で保持レジスタを読み、");
  });

  it("marks, checks and moves part by part, and is done after all three", () => {
    expect(auditSim([]).done).toBe(false);
    expect(auditSim([]).view).toBe(0);
    // A mark on a later part before the current one is checked is ignored.
    expect(auditSim([{ action: "mark", part: 1, line: 0 }]).marks[1]?.size).toBe(0);
    const s1 = auditSim([
      { action: "mark", part: 0, line: 1 },
      { action: "mark", part: 0, line: 3 },
      { action: "mark", part: 0, line: 3 },
      { action: "check", part: 0 },
      { action: "mark", part: 0, line: 2 },
    ]);
    expect(s1.checked).toEqual([true, false, false]);
    expect(s1.view).toBe(0);
    expect([0, 1, 2, 3].map((i) => lineResult(s1, 0, i))).toEqual(["fine", "caught", "missed", "fine"]);
    expect(partSummary(s1, 0)).toBe("この段の誤り 2つ・印を付けて見つけた誤り 1つ");
    const acts = [0, 1, 2].flatMap((p) => [
      { action: "view", part: p },
      { action: "check", part: p },
    ]);
    const all = auditSim(acts);
    expect(all.done).toBe(true);
    expect(auditSim([...acts, { action: "view", part: 0 }]).view).toBe(0);
    // Checking twice or out of turn changes nothing.
    expect(auditSim([{ action: "check", part: 2 }]).checked).toEqual([false, false, false]);
  });

  it("has a 確認 whose wrong design is the scale's direction, decidable from the question and the figure", () => {
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    for (const w of ABSOLUTE) expect(wrong, w).not.toContain(w);
    const right = c.check.statements.filter((s) => !s.correct).map((s) => s.text);
    expect(right.some((t) => ABSOLUTE.some((w) => t.includes(w)))).toBe(true);
    for (const r of REASONS)
      if (wrong.includes(r))
        expect(
          right.some((t) => t.includes(r)),
          r,
        ).toBe(true);
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(c.check.question).toContain(`誤っている${unit.claim_noun}はどれでしょう？`);
    expect(c.check.undecidable).toMatch(/^実は、この情報で決められます。質問に/);
    expect(wrong).toContain("scale 列を 100");
    // L-054: the answer carries no reason clause that the true options lack.
    expect(wrong).not.toContain("に合わせて");
    expect(c.check.asked).toContain("多機能の電力計");
    expect(c.check.asked).not.toContain("誤りがいくつか");
    expect(c.check.explain).toContain("電圧の ×0.1 を scale 列 0.1 にしたのと同じく");
    // Another true option on the same topic (scale), and a new idea not on 触る.
    expect(right.some((t) => t.includes("scale 列は 0.1"))).toBe(true);
    expect(right.some((t) => t.includes("discrete_input"))).toBe(true);
    expect(touch).not.toContain("discrete_input");
    expect(touch).not.toContain("0.01");
    expect(touch).not.toContain("100 に");
    for (const v of AUDIT_VARIANTS) {
      expect(auditVars(v).answer).not.toContain("0.01");
      // No 予想 version reverses the multiplier as the 確認's answer does (×0.1 → 10).
      expect(v.scale === v.factor || v.scale === 1, v.id).toBe(true);
    }
    // The rule that decides it is in the question (L-313).
    expect(c.check.asked).toContain("scale 列は読んだ数に掛ける数");
    expect(CHECK_FACTS.join()).toContain("×0.01");
    // Numbers in the options and the explanation come from the engine.
    expect(right.join()).toContain(`address 列を ${auditDoc("30101").address} に`);
    expect(right.join()).toContain(`${auditSent(1023, 0.1)} V`);
    expect(right.join()).toContain(`機能コード ${String(auditFunctionCode("10003")).padStart(2, "0")}`);
    expect(c.check.fix).toContain(`==${auditSent(98, 0.01)}==`);
    expect(c.check.explain).toContain(`${auditSent(98, 100)} で送ります`);
    // L-334: the wrong design and the correct instruction fit on a 320px screen.
    expect([...`${wrong}${c.check.fix}`].length).toBeLessThanOrEqual(200);
    // The 確認 scene is none of the 予想 versions' points (L-317).
    for (const v of AUDIT_VARIANTS) expect(`${c.check.asked}${CHECK_FACTS.join()}`).not.toContain(v.doc);
    expect(auditOk({ kind: "scale", factor: 0.01, scale: 100 })).toBe(false);
  });

  it("adds no word: its 用語 step looks back on the six words of earlier required units", () => {
    expect(glossary.map((e) => e.id)).not.toContain(unit.term_id);
    expect(units.filter((u) => u.term_id === unit.term_id).map((u) => u.id)).toEqual(["8-7"]);
    const review = c.review ?? [];
    expect(review.map((r) => [r.label, r.unitId])).toEqual(CHECKLIST);
    for (const r of review) {
      const from = units.find((u) => u.id === r.unitId);
      expect(from?.required, r.unitId).toBe(true);
      expect(findTerm(from?.term_id ?? ""), r.unitId).toBeDefined();
      expect(unitOrder(r.unitId)).toBeLessThan(unitOrder("8-7"));
    }
    expect(c.term.choices).toEqual(["", "", ""]);
    expect(c.term.word).toBe("");
    expect(unit.sections.用語).not.toMatch(/^- /m);
    expect(() =>
      parseReviewSection("問い\n\n> 見直す語: 番地（3-3）\n\n> できること: x\n\n> 明日の問い: y"),
    ).toThrow();
    expect(
      reviewedIds(
        [
          { action: "review", unit: "3-2" },
          { action: "review", unit: "9-9" },
          { action: "mark", part: 0, line: 0 },
        ],
        review,
      ),
    ).toEqual(new Set(["3-2"]));
  });

  it("has no number followed by 件 or 日 in the title, goal or can_do, says 返事 nowhere and keeps the sheet order", () => {
    for (const t of [unit.title, unit.goal, unit.can_do]) expect(t).not.toMatch(/\d+\s*[件日]/);
    const all = [...Object.values(unit.sections), AUDIT_DONE, touch].join("\n");
    expect(all).not.toContain("返事");
    expect(unit.mentor_note?.length ?? 0).toBeLessThanOrEqual(200);
    const cut = touch.indexOf("ためしたあとに出る文");
    expect(cut).toBeGreaterThan(0);
    for (const [w] of AUDIT_WORDS) expect(touch.indexOf(w)).toBeLessThan(cut);
    for (const p of PARTS) {
      expect(touch.lastIndexOf(p.doneText)).toBeGreaterThan(cut);
      for (const l of p.lines) {
        expect(touch.indexOf(l.text)).toBeLessThan(cut);
        expect(touch.indexOf(l.after)).toBeGreaterThan(cut);
      }
    }
    expect(auditSheetTouch()).toBe(touch);
  });

  it("is previewed by 8-6 through its 予想 and previews 8-8's 予想", () => {
    // 8-6 is on another branch; its 明日の問い asks how many errors a long AI design has.
    expect(c.predict.question).toContain("誤りはいくつ");
    expect(c.term.tomorrow).toContain("組はいくつ");
    expect(c.term.tomorrow).not.toContain("証明書");
    // 8-8's word is セキュリティポリシー: the question uses 8-8's 予想 words, not the word (L-342).
    expect(c.term.tomorrow).not.toContain("セキュリティ");
    expect(c.term.tomorrow).toContain("暗号の方式と守り方");
    expect(c.term.tomorrow).not.toMatch(/\d/);
  });
});

describe("8-7 in spaced review and the 30-second review", () => {
  // checkQuestion copies only the 確認 text; PM-4's document comes back as facts (L-402).
  it("asks its 確認 again with PM-4's document as facts", () => {
    expect(AUDIT_REVIEW_FACTS.join()).toContain("力率: 入力レジスタ 30105・×0.01");
    for (const q of unit.review_q)
      for (const v of unit.variants ?? []) {
        const shown = reviewQuestion(
          {
            unit_id: "8-7",
            item_unit: "8-7",
            q,
            variant_id: v.id,
            axis: unit.axis ?? "",
            protocol: unit.protocol ?? null,
            holdout: Boolean(v.holdout),
            due: true,
            attempt: 1,
          },
          (x) => (x === "8-7" ? unit : undefined),
        )?.question;
        expect(shown?.facts, `${q} ${v.id}`).toEqual([...AUDIT_REVIEW_FACTS]);
        expect(shown?.facts).toEqual(expect.arrayContaining([...CHECK_FACTS]));
        expect(shown?.asked).toBe(c.check.asked);
        expect(shown?.choices.filter((ch) => ch.correct)).toHaveLength(1);
      }
  });
});
