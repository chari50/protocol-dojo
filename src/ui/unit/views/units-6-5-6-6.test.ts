import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES, checkTermInAsked, checkTermInConcepts } from "../../../content/checks";
import { concepts } from "../../../content/concepts";
import { findTerm, glossary } from "../../../core/glossary";
import { bumpVersion, forwardedTo, neededBump, readsIn, receive, sendsFor } from "../../../engine";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import {
  CHECK_SUBSCRIBERS,
  MQTT_DONE,
  MQTT_PRODUCT,
  MQTT_VARIANTS,
  MQTT_WORDS,
  predictLines as mqttPredictLines,
  mqttSheetStage,
  mqttSheetTouch,
  mqttTouch,
  mqttVars,
  OTHER_TOPIC,
  predictCounts,
  sentLines,
  TOPIC,
} from "./mqtt-variants";
import {
  RECEIVER_RULE,
  receiverNote,
  SCHEMA_DONE,
  SCHEMA_VARIANTS,
  SCHEMA_WORDS,
  schemaSheetStage,
  schemaSheetTouch,
  schemaTouch,
  schemaVars,
} from "./schema-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 6-5 (schema) and 6-6 (mqtt). */

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  {
    id: "6-5",
    sim: "schema",
    required: true,
    variants: SCHEMA_VARIANTS,
    vars: (v: unknown) => schemaVars(v as never),
    done: SCHEMA_DONE,
    parts: ["破壊的", "breaking", "Breaking"],
  },
  {
    id: "6-6",
    sim: "mqtt",
    required: false,
    variants: MQTT_VARIANTS,
    vars: (v: unknown) => mqttVars(v as never),
    done: MQTT_DONE,
    parts: ["ブローカー", "broker", "Broker"],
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

describe.each(UNITS)("unit $id", ({ id, sim, required, variants, vars, done, parts }) => {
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

  it("keeps the term word out of the mentor note and the taught concept (L-213・L-257)", () => {
    const word = findTerm(unit.term_id ?? "")?.word.ja ?? "";
    expect(word).not.toBe("");
    expect((unit.mentor_note ?? "").toLowerCase()).not.toContain(word.toLowerCase());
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

  it("is a deep unit with its view, sheet texts and one holdout", () => {
    expect(unit.level).toBe("deep");
    expect(unit.required).toBe(required);
    expect(unit.sim).toBe(sim);
    const view = getUnitView(sim);
    expect(view?.sheetStage?.(unit, [], "predict")).toMatch(/^画面の図/);
    expect(view?.sheetStage?.(unit, [], "check")).toMatch(/^画面の図/);
    expect(view?.sheetAfterTerm).toBeDefined();
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("asks a 予想 whose answer differs between the learning versions, and not in the title or goal", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    const right = c.predict.options.find((o) => o.correct)?.text ?? "";
    const answers = variants.map((v) => fill(right, vars(v)));
    expect(new Set(answers).size).toBe(answers.length);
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

describe("6-5 schema", () => {
  const unit = read("6-5");
  const c = parseDrillContent(unit.sections);

  it("follows ADR 0012: additive bumps the right number, breaking the left", () => {
    expect(bumpVersion("1.1", "minor")).toBe("1.2");
    expect(bumpVersion("1.1", "major")).toBe("2.0");
    expect(bumpVersion("1.0", "minor")).toBe("1.1");
    expect(neededBump("add")).toBe("minor");
    expect(neededBump("rename")).toBe("major");
    expect(neededBump("meaning")).toBe("major");
    expect(receive(1, "1.1", "rename")).toBe("missing");
    expect(receive(1, "2.0", "rename")).toBe("held");
  });

  it("takes every 予想 answer from the engine, each version a different one", () => {
    expect(SCHEMA_VARIANTS.map((v) => schemaVars(v).right)).toEqual([
      "今までどおりの値が出る",
      "グラフに出ず、保留の箱に入る",
      "違う大きさの値が出る",
    ]);
    for (const v of SCHEMA_VARIANTS) {
      const x = schemaVars(v);
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
      expect(x.answer?.startsWith(`「${x.right}」です。`)).toBe(true);
      // The rule that decides it is on the figure (L-165・L-359), with the version it was set to.
      const fig = schemaSheetStage(v, "predict");
      expect(fig).toContain(RECEIVER_RULE);
      expect(fig).toContain(`更新のあとの schema_version: ${v.version}`);
      // The figure never names the rename the 確認 is about.
      expect(fig).not.toContain("tag");
    }
  });

  it("runs the 触る from the engine and never shows a rename, which the 確認 asks (L-117)", () => {
    expect(receiverNote("add", "minor")).toContain("今までどおり描きました");
    expect(receiverNote("meaning", "minor")).toContain("235 ℃");
    expect(receiverNote("meaning", "major")).toContain("保留の箱へ移しました");
    expect(receiverNote("add", "major")).toContain("保留の箱へ移しました");
    const sheet = schemaSheetTouch();
    expect(sheet).not.toMatch(/"tag"/);
    expect(sheet).not.toContain("名前を変え");
    expect(sheet).not.toContain("1.1 のまま");
    const t = schemaTouch([
      { action: "change", change: "add" },
      { action: "bump", bump: "minor" },
      { action: "change", change: "meaning" },
      { action: "bump", bump: "major" },
    ]);
    expect(t.all).toBe(true);
    expect(schemaTouch([{ action: "bump", bump: "minor" }]).done).toEqual(["add-minor"]);
    expect(schemaTouch([{ action: "bump", bump: "bogus" }]).done).toEqual([]);
    const wrong = c.check.statements.find((s) => s.correct)?.text ?? "";
    expect(wrong).toContain("1.1 のまま");
  });

  it("keeps the words before the notes on the sheet", () => {
    const sheet = schemaSheetTouch();
    const cut = sheet.indexOf("ためしたあとに出る文");
    expect(cut).toBeGreaterThan(0);
    expect(sheet.indexOf(receiverNote("meaning", "major"))).toBeGreaterThan(cut);
    for (const [w] of SCHEMA_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});

describe("6-6 mqtt", () => {
  const unit = read("6-6");
  const c = parseDrillContent(unit.sections);

  it("counts sends from the engine: HTTPS once per API, MQTT once per value", () => {
    expect(readsIn(10, 2)).toBe(5);
    expect(readsIn(10, 2, true)).toBe(6);
    expect(sendsFor("https", 5, 3)).toBe(15);
    expect(sendsFor("mqtt", 5, 3)).toBe(5);
    expect(MQTT_VARIANTS.map((v) => mqttVars(v).right)).toEqual(["15", "5", "20"]);
    for (const v of MQTT_VARIANTS) {
      const x = mqttVars(v);
      const n = predictCounts(v);
      expect(new Set([x.right, x.w1, x.w2]).size).toBe(3);
      expect(x.w2).toBe(String(n.withEnd));
      expect(x.answer?.startsWith(`${x.right}回です。`)).toBe(true);
      // The rule (what is counted) is on the figure (L-145・L-308).
      expect(mqttSheetStage(v, "predict")).toContain("10分ちょうどの回は数えない");
      // The answer is none of the numbers on the figure or in the question (L-300 judge).
      const shown = [...mqttPredictLines(v).join(" ").matchAll(/\d+/g)].map((m) => m[0]);
      shown.push(...[...c.predict.question.matchAll(/\d+/g)].map((m) => m[0]));
      expect(shown, v.id).not.toContain(x.right);
    }
  });

  it("forwards to the matching subscriptions only; 触る never shows another topic (L-117)", () => {
    expect(forwardedTo(TOPIC, CHECK_SUBSCRIBERS)).toEqual(["保存アプリ", "画面アプリ"]);
    const sheet = mqttSheetTouch();
    expect(sheet).not.toContain(OTHER_TOPIC);
    expect(sheet).not.toContain("SA-T");
    expect(sheet).not.toContain("分析アプリ");
    expect(sentLines({ method: "mqtt", sub: true }).join()).toContain("保存アプリ・画面アプリ");
    expect(sentLines({ method: "mqtt", sub: false }).join()).not.toContain("画面アプリ");
    const t = mqttTouch([
      { action: "send" },
      { action: "method", method: "mqtt" },
      { action: "send" },
      { action: "sub", on: true },
      { action: "send" },
    ]);
    expect(t.all).toBe(true);
    expect(mqttTouch([{ action: "method", method: "mqtt" }]).done).toEqual([]);
  });

  it("leaves QoS and retain to 6-7 and says the product sends HTTPS only", () => {
    for (const text of [mqttSheetTouch(), MQTT_PRODUCT, unit.sections.確認 ?? "", unit.mentor_note ?? ""]) {
      expect(text).not.toMatch(/QoS|retain|LWT|遺言/i);
    }
    expect(MQTT_PRODUCT).toContain("ネットワークで送るのは、いまは HTTPS の POST だけ");
  });

  it("keeps the words before the notes on the sheet", () => {
    const sheet = mqttSheetTouch();
    const cut = sheet.indexOf("送ったあとに出る文");
    expect(cut).toBeGreaterThan(0);
    expect(sheet.indexOf(sentLines({ method: "mqtt", sub: true })[0] ?? "")).toBeGreaterThan(cut);
    for (const [w] of MQTT_WORDS) expect(sheet.indexOf(w)).toBeLessThan(cut);
  });
});
