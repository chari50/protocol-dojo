import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES, checkTermInAsked, checkTermInConcepts } from "../../../content/checks";
import { concepts } from "../../../content/concepts";
import { findTerm, glossary } from "../../../core/glossary";
import { copiesDelivered, countWordVisible, readsWhileDown, valuesDelivered } from "../../../engine";
import { reviewQuestion } from "../../review/questions";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import {
  LEVEL_RULE,
  MQTT_CUT_DONE,
  MQTT_CUT_PRODUCT,
  MQTT_CUT_VARIANTS,
  MQTT_CUT_WORDS,
  mqttCutSheetStage,
  mqttCutSheetTouch,
  mqttCutTouch,
  mqttCutVars,
  OUTBOX_RULE,
  CHECK_LINES as QC_CHECK,
  predictCounts as qcCounts,
  predictLines as qcPredictLines,
  READS,
  runLines,
} from "./mqttcut-variants";
import { SEGMENT_VARIANTS, segmentVars } from "./segment-variants";
import {
  CHANGED_WORD,
  copiedLines,
  packetsOf,
  SHAPE_V2C,
  SNMP_WIRE_DONE,
  SNMP_WIRE_PRODUCT,
  SNMP_WIRE_VARIANTS,
  SNMP_WIRE_WORDS,
  CHECK_LINES as SW_CHECK,
  snmpWireSheetStage,
  snmpWireSheetTouch,
  snmpWireTouch,
  snmpWireVars,
  predictLines as swPredictLines,
} from "./snmpwire-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 6-7 (mqttcut) and 8-6 (snmpwire). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "6-7",
    sim: "mqttcut",
    level: "deep",
    required: false,
    variants: MQTT_CUT_VARIANTS,
    vars: (v: unknown) => mqttCutVars(v as never),
    done: MQTT_CUT_DONE,
    parts: ["QoS", "qos", "Quality of Service", "クオリティ"],
  },
  {
    id: "8-6",
    sim: "snmpwire",
    level: "practice",
    required: true,
    variants: SNMP_WIRE_VARIANTS,
    vars: (v: unknown) => snmpWireVars(v as never),
    done: SNMP_WIRE_DONE,
    parts: ["コミュニティ", "community", "Community"],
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

describe.each(UNITS)("unit $id", ({ id, sim, level, required, variants, vars, done, parts }) => {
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

  it("keeps the term word out of the mentor note, the taught concept and the sources (L-213・L-257)", () => {
    const word = findTerm(unit.term_id ?? "")?.word.ja ?? "";
    expect(word).not.toBe("");
    for (const w of parts) expect(unit.mentor_note ?? "", w).not.toContain(w);
    for (const t of unit.teaches ?? []) {
      const k = concepts.find((x) => x.id === t);
      for (const w of parts) {
        expect(k?.name, w).not.toContain(w);
        expect(k?.short, w).not.toContain(w);
        expect(JSON.stringify(k?.aliases ?? {}), w).not.toContain(w);
      }
    }
    for (const cl of unit.claims) for (const w of parts) expect(cl.source, w).not.toContain(w);
  });

  it("has its view, sheet texts and one holdout", () => {
    expect(unit.level).toBe(level);
    expect(unit.required).toBe(required);
    expect(unit.sim).toBe(sim);
    const view = getUnitView(sim);
    expect(view?.sheetStage?.(unit, [], "predict")).toMatch(/^画面の図/);
    expect(view?.sheetStage?.(unit, [], "check")).toMatch(/^画面の図/);
    expect(view?.sheetAfterTerm).toBeDefined();
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("asks a 予想 whose answer differs between the versions, and not in the title or goal", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    const right = c.predict.options.find((o) => o.correct)?.text ?? "";
    const answers = variants.map((v) => fill(right, vars(v)));
    expect(new Set(answers).size).toBe(answers.length);
    for (const v of variants) {
      const opts = c.predict.options.map((o) => fill(o.text, vars(v)));
      expect(new Set(opts).size, v.id).toBe(opts.length);
      for (const o of opts) {
        expect(o).not.toMatch(/\{\w+\}/);
        for (const r of REASONS) expect(o).not.toContain(r);
      }
      const q = fill(c.predict.question, vars(v));
      expect([...q].length, q).toBeLessThanOrEqual(40);
      const answer = fill(c.predict.answer, vars(v));
      expect(answer).not.toMatch(/\{\w+\}/);
      for (const sentence of answer.split("。").filter((t) => t !== ""))
        expect(sentence, v.id).toMatch(/(です|ます|ました|ません|でした|ましょう)$/);
      const a = fill(right, vars(v));
      for (const text of [unit.title, unit.goal, unit.can_do])
        expect(text).not.toMatch(new RegExp(`(?<![\\w\\d])${a}(?![\\w\\d])`));
      // The answer is none of the numbers on the figure or in the question (L-268・2-7/2-8 judge).
      const fig = getUnitView(sim)?.sheetStage?.(unit, [], "predict") ?? "";
      const n = vars(v).right ?? "";
      const figV = id === "6-7" ? qcPredictLines(v as never) : swPredictLines(v as never);
      const shown = [...`${figV.join(" ")} ${c.predict.question}`.matchAll(/\d+/g)].map((m) => Number(m[0]));
      expect(shown, v.id).not.toContain(Number(n));
      expect(fig).toMatch(/^画面の図/);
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
      expect(c.check.undecidable).not.toContain(w);
      for (const st of ["predict", "check"] as const)
        expect(getUnitView(sim)?.sheetStage?.(unit, [], st)).not.toContain(w);
    }
    const check = unit.sections.確認 ?? "";
    expect(check.split(c.term.word).length - 1).toBe(1);
    expect(check).not.toMatch(new RegExp(`${c.term.word}[）)]`));
    expect(check).not.toMatch(new RegExp(`[（(]${c.term.word}`));
    const wrongs = c.term.choices.filter((x) => x !== c.term.word);
    // The one sentence with the word lists every distractor and a fourth word, in one role (L-358).
    const sentence = c.check.explain.split("。").find((s) => s.includes(c.term.word)) ?? "";
    for (const d of wrongs) expect(sentence, d).toContain(d);
    expect(sentence.split("・").length).toBeGreaterThanOrEqual(4);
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
      for (const t of others) expect(t, d).not.toContain(d);
    }
  });

  it("has no number followed by 件 or 日 in the title, goal or can_do (L-094)", () => {
    for (const t of [unit.title, unit.goal, unit.can_do]) expect(t).not.toMatch(/\d+\s*[件日]/);
  });

  it("keeps the words before the notes on the sheet (L-115)", () => {
    const cut = touch.search(/(押した|写した)あとに出る文/);
    expect(cut).toBeGreaterThan(0);
    const words = id === "6-7" ? MQTT_CUT_WORDS : SNMP_WIRE_WORDS;
    for (const [w] of words) expect(touch.indexOf(w)).toBeLessThan(cut);
    expect(touch.indexOf(done)).toBeGreaterThan(cut);
  });
});

describe("6-7 mqttcut", () => {
  const unit = read("6-7");
  const c = parseDrillContent(unit.sections);

  it("counts the values that reach the server from the engine", () => {
    expect(readsWhileDown(12, { cutAfter: 3, backAt: 7.5 })).toEqual([4, 5, 6, 7]);
    expect(valuesDelivered(12, 1, { cutAfter: 3, backAt: 7.5 })).toBe(8);
    expect(valuesDelivered(12, 0, { cutAfter: 3, backAt: 7.5 })).toBe(7);
    expect(() => valuesDelivered(12, 1, { cutAfter: 3, backAt: 7 })).toThrow(RangeError);
    expect(MQTT_CUT_VARIANTS.map((v) => mqttCutVars(v).right)).toEqual(["8", "9", "7"]);
    expect(MQTT_CUT_VARIANTS.map((v) => v.level)).toEqual([1, 0, 2]);
    for (const v of MQTT_CUT_VARIANTS) {
      const x = mqttCutVars(v);
      const n = qcCounts(v);
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
      // Review item 8: 12 is gone; w2 is the off-by-one at the edge of the outage.
      expect(x.w2).not.toBe(String(READS));
      expect(Math.abs(Number(x.w2) - Number(x.right))).toBe(1);
      expect(x.answer?.startsWith(`${x.right}個です。`)).toBe(true);
      expect(x.answer).toContain(`${n.down.length}個は`);
      // The rule that decides it is on the figure (L-165・L-359).
      const fig = mqttCutSheetStage(v, "predict");
      expect(fig).toContain(LEVEL_RULE);
      expect(fig).toContain(OUTBOX_RULE);
      // Review item 2: the figure does not give the 確認's reason (levels ≠ outbox) away.
      expect(OUTBOX_RULE).not.toMatch(/段階|返事待ち/);
      expect(fig).toContain("切れたことにすぐ気づいた");
      expect(fig).toContain("返事待ちの値を送り直せる指定");
      expect(fig).toContain(`段階 ${v.level}`);
      // 6-6's 予想 values are not reused (L-300).
      for (const old of ["15", "5", "20", "18", "6", "24"]) expect(x.right, v.id).not.toBe(old);
    }
  });

  it("runs the 触る from the engine and never mentions an outbox, which the 確認 asks (L-117)", () => {
    expect(copiesDelivered(0, "before")).toBe(0);
    expect(copiesDelivered(1, "after")).toBe(2);
    expect(copiesDelivered(2, "after")).toBe(1);
    expect(runLines({ level: 1, cut: "after" }).at(-1)).toBe("保存アプリに届いた 13:20 の値: 2回");
    expect(runLines({ level: 0, cut: "before" }).at(-1)).toBe("保存アプリに届いた 13:20 の値: 0回");
    const sheet = mqttCutSheetTouch();
    expect(sheet).not.toContain("outbox");
    expect(sheet).not.toContain("2時間");
    // Judge items 1・3: the subscription level is stated, and the Will timing and the online re-publish are shown.
    expect(sheet).toContain("段階 2 で購読");
    // Review items 6・12: the Will is retained and sent without delay; the sheet's button names are the screen's.
    expect(sheet).toContain("待たずに配る指定で、retain を付けた遺言");
    expect(sheet).toContain("切れる所「publish が着く前」「サーバーに着いたあと（返事が戻る前）」");
    expect(runLines({ level: 0, cut: "before" }).join()).toContain("online を publish し直した");
    const t = mqttCutTouch([
      { action: "run" },
      { action: "level", level: 1 },
      { action: "cut", cut: "after" },
      { action: "run" },
      { action: "level", level: 2 },
      { action: "run" },
    ]);
    expect(t.all).toBe(true);
    expect(mqttCutTouch([{ action: "level", level: 5 }, { action: "run" }]).done).toEqual(["l0-before"]);
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("outbox は外します");
  });

  it("keeps the 確認 scene apart from the 予想 and 触る (L-317) and says the product sends HTTPS only", () => {
    expect(QC_CHECK.join()).toContain("2時間");
    expect(QC_CHECK.join()).toContain("設計の話");
    expect(MQTT_CUT_PRODUCT).toContain("いまは HTTPS の POST だけ");
    expect(MQTT_CUT_PRODUCT).toContain("既定 72時間");
  });
});

describe("8-6 snmpwire", () => {
  const unit = read("8-6");
  const c = parseDrillContent(unit.sections);

  it("counts readable packets from the engine, and the wrong readings never land on the answer", () => {
    expect(SNMP_WIRE_VARIANTS.map((v) => snmpWireVars(v).right)).toEqual(["5", "8", "6"]);
    for (const v of SNMP_WIRE_VARIANTS) {
      const x = snmpWireVars(v);
      const p = packetsOf(v);
      expect(x.right).toBe(String(countWordVisible(p)));
      expect(new Set([x.w1, x.w2, x.right, x.w3]).size).toBe(4);
      // Ascending, so the options read in order on every version.
      expect([x.w1, x.w2, x.right, x.w3].map(Number)).toEqual(
        [x.w1, x.w2, x.right, x.w3].map(Number).sort((a, b) => a - b),
      );
      expect(x.answer?.startsWith(`${x.right}つです。`)).toBe(true);
      expect(snmpWireSheetStage(v, "predict")).toContain(SHAPE_V2C);
      // 8-5's 予想 values are not reused (L-300).
      for (const old of ["2", "3", "4"]) expect(x.right, v.id).not.toBe(old);
      // …and, now that 8-5 is merged, none of its final 予想 answers either.
      for (const s of SEGMENT_VARIANTS) expect(x.right, `${v.id} vs ${s.id}`).not.toBe(segmentVars(s).right);
    }
  });

  it("shows on 触る that a changed word is still readable on v2c, and only the user on v3", () => {
    expect(copiedLines({ version: "v2c", word: "changed" }).join()).toContain(CHANGED_WORD);
    const v3 = copiedLines({ version: "v3", word: "public" }).join();
    expect(v3).not.toContain("public");
    expect(v3).not.toContain("= 24");
    expect(v3).toContain("利用者 gw-reader");
    // Judge 6-7・8-6 item 4: more than the user name travels in clear (engine ID, HMAC, salt).
    expect(v3).not.toContain("名前だけ");
    // Review item 7: the v3 exchange needed before a Get is already done (no engine ID word).
    expect(snmpWireSheetTouch()).toContain("v3 のときは、確かめに要るやりとりは前の読み取りで済ませています");
    expect(snmpWireSheetTouch()).not.toContain("エンジン");
    expect(SNMP_WIRE_DONE).not.toContain("名前のほかは読めません");
    const t = snmpWireTouch([
      { action: "copy" },
      { action: "word", word: "changed" },
      { action: "copy" },
      { action: "version", version: "v3" },
      { action: "copy" },
    ]);
    expect(t.all).toBe(true);
    // The 確認's scene (factory settings, tenants on the net) is not on 触る (L-317).
    const sheet = snmpWireSheetTouch();
    expect(sheet).not.toContain("private");
    expect(sheet).not.toContain("テナント");
  });

  it("states the product's SNMP support as the code has it (v2c and v3 authPriv)", () => {
    expect(SNMP_WIRE_PRODUCT).toContain("v2c と v3");
    expect(SNMP_WIRE_PRODUCT).toContain("authPriv だけ");
    expect(SNMP_WIRE_PRODUCT).toContain("forbid_v2c");
    expect(SNMP_WIRE_PRODUCT).not.toContain("v2c だけ");
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("public のまま");
  });
});

describe("6-7・8-6 in spaced review and the 30-second review", () => {
  // checkQuestion copies only the 確認 text; the figure the options are judged against comes back as facts.
  for (const [id, lines, must] of [
    ["6-7", QC_CHECK, "2時間止まる"],
    ["8-6", SW_CHECK, "Trap に添える合言葉は、読み取りの合言葉とは別の欄で、工場出荷のまま"],
  ] as const) {
    it(`${id} asks its 確認 again with the 確認 figure as facts`, () => {
      const unit = read(id);
      for (const q of unit.review_q)
        for (const v of unit.variants ?? []) {
          const shown = reviewQuestion(
            {
              unit_id: id,
              item_unit: id,
              q,
              variant_id: v.id,
              axis: unit.axis ?? "",
              protocol: unit.protocol ?? null,
              holdout: Boolean(v.holdout),
              due: true,
              attempt: 1,
            },
            (x) => (x === id ? unit : undefined),
          )?.question;
          expect(shown?.facts, `${q} ${v.id}`).toEqual([...lines]);
          expect(shown?.facts?.join(), q).toContain(must);
          expect(shown?.asked).toBe(parseDrillContent(unit.sections).check.asked);
          expect(shown?.choices.filter((ch) => ch.correct)).toHaveLength(1);
        }
    });
  }
});
