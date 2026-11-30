import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { findTerm } from "../../../core/glossary";
import { DIAG_STAGE_LABELS, DIAG_STAGES, failingStage } from "../../../engine";
import { getUnitView } from "../registry";
import {
  auditError,
  DIAG_DONE,
  DIAG_SCENES,
  DIAG_VARIANTS,
  DIAG_WORDS,
  diagProgress,
  diagSheetTouch,
  diagVars,
  sceneStage,
  sceneTitle,
} from "./diag-variants";
import { parseDrillContent } from "./drill/content";
import { MBADDRESS_VARIANTS } from "./mbaddress-variants";
import { MBTABLE_VARIANTS } from "./mbtable-variants";
import { fill } from "./wordorder-content";
import "./index";

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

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

/** Runs of 3+ letters (no spaces or punctuation) of `b` that also appear in `a`. */
function sharedWords(a: string, b: string, min = 3): string[] {
  const strip = (t: string) => t.replace(/[\s、。・？！（）「」()?!,.]/g, "|");
  const A = strip(a);
  const out = new Set<string>();
  for (const part of strip(b).split("|"))
    for (let i = 0; i + min <= part.length; i++) {
      const w = part.slice(i, i + min);
      if (A.includes(w)) out.add(w);
    }
  return [...out];
}

describe("5-5 diag", () => {
  const unit = read("5-5");
  const c = parseDrillContent(unit.sections);
  const v0 = DIAG_VARIANTS[0];
  if (!v0) throw new Error("no variant");

  it("is a required practice theme-5 unit with its view registered and one holdout", () => {
    expect(unit.theme).toBe(5);
    expect(unit.level).toBe("practice");
    expect(unit.required).toBe(true);
    expect(getUnitView("diag")).toBeDefined();
    expect(unit.variants?.map((v) => v.id)).toEqual(DIAG_VARIANTS.map((v) => v.id));
    expect(DIAG_VARIANTS.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("takes the 予想 answer from the engine, and it differs between learning versions", () => {
    const answers = DIAG_VARIANTS.map((v) =>
      fill(c.predict.options.find((o) => o.correct)?.text ?? "", diagVars(v)),
    );
    DIAG_VARIANTS.forEach((v, i) => {
      const right = failingStage(v.scenario);
      expect(right).not.toBeNull();
      expect(answers[i]).toBe(DIAG_STAGE_LABELS[right ?? "reach"]);
      const shown = c.predict.options.map((o) => fill(o.text, diagVars(v)));
      expect(new Set(shown).size).toBe(shown.length);
    });
    const learning = DIAG_VARIANTS.filter((v) => !v.holdout).map((v) => failingStage(v.scenario));
    expect(new Set(learning).size).toBeGreaterThan(1);
  });

  it("offers わからない, and the title, goal and can_do give no 予想 answer", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    for (const s of DIAG_STAGES)
      for (const text of [unit.title, unit.goal, unit.can_do])
        expect(text).not.toContain(DIAG_STAGE_LABELS[s]);
    for (const v of DIAG_VARIANTS)
      expect(fill(c.predict.question, diagVars(v)).length).toBeLessThanOrEqual(40);
  });

  it("does not let the 予想 question and its right option share a key word (judge 5-5 G)", () => {
    for (const v of DIAG_VARIANTS) {
      const q = fill(c.predict.question, diagVars(v));
      const right = fill(c.predict.options.find((o) => o.correct)?.text ?? "", diagVars(v));
      expect(sharedWords(q, right), v.id).toEqual([]);
    }
  });

  it("has a 確認 whose wrong 手順 has one error, no absolute words and no 「ので、」 cue", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
    expect(c.check.statements.some((s) => !s.correct && ABSOLUTE.some((w) => s.text.includes(w)))).toBe(true);
    // 「〜ので、」 is not only on the wrong one.
    expect(wrong?.text).not.toContain("ので、");
    expect(c.check.statements.some((s) => !s.correct && s.text.includes("ので、"))).toBe(true);
    expect(c.check.question).toContain("誤っている手順はどれでしょう？");
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(c.check.undecidable).toMatch(/^実は、この情報で決められます。/);
    // The 確認's device and address are the stage figure's (L-021).
    expect(c.check.asked).toContain("PM-5（192.0.2.35）");
    for (const t of [c.check.asked, c.check.fix, c.check.explain, ...c.check.statements.map((s) => s.text)])
      expect(t).not.toMatch(/\{\w+\}/);
  });

  it("asks for the term first, and names it on the 触る screen before 用語 without a bracketed definition (L-013)", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.question).not.toContain(c.term.word);
    // Shown once after scene 1, not next to its definition (judge 5-5 F).
    const first = DIAG_SCENES[0];
    expect(first?.note).toContain(c.term.word);
    expect(first?.note).not.toContain(`${c.term.word}（`);
    expect(DIAG_DONE).not.toContain(c.term.word);
    expect(c.term.choices).toContain("疎通確認");
  });

  it("fills every placeholder for every version", () => {
    const texts = [
      c.predict.question,
      c.predict.answer,
      c.touch.instruction,
      ...c.predict.options.map((o) => o.text),
    ];
    for (const v of DIAG_VARIANTS) for (const t of texts) expect(fill(t, diagVars(v))).not.toMatch(/\{\w+\}/);
  });

  it("has more scenes than stages, each stage at least once, and the last scene is not the only one of its stage", () => {
    const stages = DIAG_SCENES.map(sceneStage);
    expect(DIAG_SCENES.length).toBeGreaterThan(DIAG_STAGES.length);
    expect(new Set(stages)).toEqual(new Set(DIAG_STAGES));
    expect(new Set(DIAG_SCENES.map((s) => s.key)).size).toBe(DIAG_SCENES.length);
    // The last scene's stage also comes earlier, so it cannot be found by elimination (L-043).
    const last = stages.at(-1);
    expect(stages.filter((x) => x === last).length).toBeGreaterThan(1);
    // 返事の中身 is not last, and comes before the first converter scene (judge 5-5 E).
    expect(stages.indexOf("reply")).toBeLessThan(stages.indexOf("unit"));
    expect(stages.filter((x) => x === "reply").length).toBeGreaterThan(1);
    // A connection that gets no reply at all is a stage-3 scene (judge 5-5 N).
    expect(DIAG_SCENES.some((s) => s.scenario.silent && sceneStage(s) === "unit")).toBe(true);
  });

  it("writes the audit line as the product does (format_comm_error, could not connect)", () => {
    const refused = DIAG_SCENES.find((s) => s.key === "refused");
    if (!refused) throw new Error("no scene");
    expect(auditError(refused)).toBe(
      "modbus device 'PM-6' at 192.0.2.36:502: all read attempts failed (ConnectionError: could not connect to 192.0.2.36:502); next step: …",
    );
    // A refused and a timed-out connection write the same line: ping tells them apart.
    const filtered = DIAG_SCENES.find((s) => s.key === "filtered");
    const reach = DIAG_SCENES.find((s) => s.key === "reach");
    if (!filtered || !reach) throw new Error("no scene");
    expect(
      auditError(filtered)
        .replace("PM-8", "X")
        .replace(/192\.0\.2\.38/g, "H"),
    ).toBe(
      auditError(reach)
        .replace("PM-7", "X")
        .replace(/192\.0\.2\.37/g, "H"),
    );
  });

  it("writes exception lines as pymodbus 3.13.0 prints them, through the gateway's code paths", () => {
    const by = (k: string) => {
      const s = DIAG_SCENES.find((x) => x.key === k);
      if (!s) throw new Error(k);
      return auditError(s);
    };
    expect(by("reply")).toBe("ExceptionResponse(dev_id=1, function_code=132, exception_code=2)");
    expect(by("unit")).toBe(
      "modbus device 'PM-22' at 192.0.2.50:502: all read attempts failed (ModbusException: Modbus Error: ExceptionResponse(dev_id=2, function_code=132, exception_code=11)); next step: …",
    );
    expect(by("silent")).toContain("(timeout after 5.0s)");
  });

  it("counts only the scene being asked, in order, and reads payloads defensively", () => {
    const [a, b] = DIAG_SCENES;
    if (!a || !b) throw new Error("no scene");
    const wrongPick = DIAG_STAGES.find((s) => s !== sceneStage(a));
    const p = diagProgress([
      { action: "stage", scene: b.key, pick: sceneStage(b) }, // not the current scene
      { action: "stage", scene: a.key, pick: wrongPick },
      { action: "stage", scene: a.key, pick: "bogus" },
      { nonsense: 1 },
    ]);
    expect(p.sorted).toEqual([]);
    expect(p.last?.right).toBe(false);
    const all = diagProgress(
      DIAG_SCENES.map((s) => ({ action: "stage", scene: s.key, pick: sceneStage(s) })),
    );
    expect(all.done).toBe(true);
    expect(all.sorted).toEqual(DIAG_SCENES.map((s) => s.key));
  });

  it("puts the scenes in the sheet, and the after-pick texts below the question", () => {
    const sheet = diagSheetTouch(v0);
    for (const [dt] of DIAG_WORDS) expect(sheet).toContain(dt);
    const after = sheet.indexOf("選んだあとに出る文");
    DIAG_SCENES.forEach((s, i) => {
      expect(sheet.indexOf(sceneTitle(s, i))).toBeLessThan(after);
      expect(sheet.indexOf(s.note)).toBeGreaterThan(after);
    });
    expect(sheet.indexOf("どの段で止まっていそう？")).toBeLessThan(after);
    expect(sheet.indexOf(DIAG_DONE)).toBeGreaterThan(after);
    expect(sheet).toContain("問いの画面");
    expect(sheet).toContain("確認の画面");
  });

  it("uses device names of its own, so no name gets a second register map (L-035)", () => {
    const others = new Set(
      [...MBADDRESS_VARIANTS, ...MBTABLE_VARIANTS].map((v) => v.device.split(" ").at(-1)),
    );
    for (const s of DIAG_SCENES) expect(others.has(s.device.split(" ").at(-1))).toBe(false);
    expect(others.has("PM-5")).toBe(false);
  });
});
