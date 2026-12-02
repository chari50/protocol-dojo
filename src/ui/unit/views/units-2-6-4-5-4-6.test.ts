import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { findTerm, glossary } from "../../../core/glossary";
import {
  asInt16,
  formatReading,
  giveUpSeconds,
  int16Misreads,
  int16Register,
  requestsSent,
  scaledInt,
  sizeClass,
  swappedReading,
} from "../../../engine";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import {
  FLOAT32_DONE,
  FLOAT32_VARIANTS,
  FLOAT32_WORDS,
  float32Progress,
  float32SheetStage,
  float32Vars,
  readAs,
  SIZE_TEXT,
} from "./float32-variants";
import {
  auditError,
  EXCEPTION_FC_HEX,
  itemLine,
  METER,
  READFAIL_DONE,
  READFAIL_VARIANTS,
  readfailProgress,
  readfailSheetStage,
  readfailVars,
  readOnce,
  STATES,
} from "./readfail-variants";
import {
  READINGS,
  SIGNED_DONE,
  SIGNED_VARIANTS,
  signedProgress,
  signedSheetStage,
  signedVars,
} from "./signed-variants";
import { fill } from "./wordorder-content";
import { VARIANT_INPUTS } from "./wordorder-variants";
import "./index";

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  { id: "2-6", sim: "readfail", variants: READFAIL_VARIANTS, vars: (v: unknown) => readfailVars(v as never) },
  { id: "4-5", sim: "float32", variants: FLOAT32_VARIANTS, vars: (v: unknown) => float32Vars(v as never) },
  { id: "4-6", sim: "signed", variants: SIGNED_VARIANTS, vars: (v: unknown) => signedVars(v as never) },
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
  "要りません",
  ...ABSOLUTE_NEGATIVES,
];
const REASON = /ので、|よう、|ため、/;
/** Every glossary word: a term's wrong choice is none of them (L-157). */
const ANSWERED_BEFORE = glossary.map((e) => e.word.ja);
/**
 * Every text a primer card can show (concept name, short, aliases, primer body): a wrong term
 * choice, without a trailing 数, must not appear there, or the card defines it (L-301).
 */
const contentDir = new URL("../../../../content/", import.meta.url);
const CONCEPTS = JSON.parse(readFileSync(new URL("concepts.json", contentDir), "utf8")) as {
  name: string;
  short: string;
  aliases: { en?: string; site: string[]; it?: string };
  primer?: string;
}[];
const PRIMER_TEXT = CONCEPTS.map((c) =>
  [
    c.name,
    c.short,
    c.aliases.en ?? "",
    ...c.aliases.site,
    c.aliases.it ?? "",
    c.primer ? readFileSync(new URL(c.primer, contentDir), "utf8") : "",
  ].join("\n"),
).join("\n");

describe.each(UNITS)("unit $id", ({ id, sim, variants, vars }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);

  it("is a required practice unit with its view registered and one holdout", () => {
    expect(unit.level).toBe("practice");
    expect(unit.required).toBe(true);
    expect(getUnitView(sim)).toBeDefined();
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("has a 予想 whose answer differs between the learning versions, not given by title/goal/can_do", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    const right = c.predict.options.find((o) => o.correct)?.text ?? "";
    const learning = variants.filter((v) => !("holdout" in v && v.holdout));
    expect(new Set(learning.map((v) => fill(right, vars(v)))).size).toBeGreaterThan(1);
    for (const v of variants) {
      const q = fill(c.predict.question, vars(v));
      expect([...q].length, q).toBeLessThanOrEqual(40);
      expect(q).not.toMatch(/\{/);
      const a = fill(right, vars(v));
      for (const text of [unit.title, unit.goal, unit.can_do]) expect(text).not.toContain(a);
      const opts = c.predict.options.map((o) => fill(o.text, vars(v)));
      expect(new Set(opts).size).toBe(opts.length);
      expect(opts.filter((o) => REASON.test(o))).toHaveLength(0);
    }
    for (const text of [unit.title, unit.goal, unit.can_do]) {
      expect(text).not.toContain(c.term.word);
      expect(text).not.toMatch(/\d+\s*[件日]/);
    }
  });

  it("has a 確認 whose answer has one concrete error, no absolute words and no lone reason", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
    const withReason = c.check.statements.filter((s) => REASON.test(s.text));
    expect(withReason.length === 0 || withReason.some((s) => !s.correct)).toBe(true);
    if (wrong && REASON.test(wrong.text)) expect(withReason.length).toBeGreaterThan(1);
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(c.check.undecidable).toMatch(/^実は、この情報で決められます。/);
  });

  it("asks for the term with a question; the word is kept off 触る and used once in the 確認, not beside a definition", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).not.toContain(c.term.word);
    const sheet = getUnitView(sim)?.sheetTouch?.(unit, []) ?? "";
    expect(sheet).not.toBe("");
    expect(sheet).not.toContain(c.term.word);
    expect(unit.sections.問い ?? "").not.toContain(c.term.word);
    for (const v of variants) {
      for (const x of Object.values(vars(v))) expect(x).not.toContain(c.term.word);
      for (const step of ["predict", "check"] as const)
        expect(getUnitView(sim)?.sheetStage?.(unit, [], step) ?? "").not.toContain(c.term.word);
    }
    const check = unit.sections.確認 ?? "";
    expect(check.split(c.term.word).length - 1).toBe(1);
    expect(check).not.toMatch(new RegExp(`${c.term.word}[）)]`));
    expect(check).not.toMatch(new RegExp(`[（(]${c.term.word}`));
    for (const w of c.term.choices.filter((x) => x !== c.term.word)) {
      expect(sheet).not.toContain(`${w}:`);
      expect(sheet).not.toContain(w);
      expect(ANSWERED_BEFORE, w).not.toContain(w);
      expect(PRIMER_TEXT, w).not.toContain(w.replace(/数$/, ""));
    }
  });

  it("never calls a notice a 返事 (L-044)", () => {
    const texts = [
      ...Object.values(unit.sections),
      getUnitView(sim)?.sheetTouch?.(unit, []) ?? "",
      ...variants.flatMap((v) => Object.values(vars(v))),
    ].join("\n");
    expect(texts).not.toMatch(/(Trap|通知|知らせ)(の|が|で)返事/);
  });
});

describe("2-6 readfail", () => {
  it("answers the 予想 with the engine: 3 requests for no reply and exception 04, 1 for exception 02", () => {
    expect(READFAIL_VARIANTS.map((v) => requestsSent(v.case))).toEqual([3, 1, 3]);
    for (const v of READFAIL_VARIANTS) {
      const fig = readfailSheetStage(v, "predict");
      expect(fig).not.toMatch(/\d回/);
      expect(readfailVars(v).right).toBe(`${requestsSent(v.case)}回`);
    }
  });

  it("writes the audit error as the product does, and sends null with comm_error", () => {
    const by = (k: string) => readOnce(STATES.find((s) => s.key === k) as never);
    expect(by("refused").error).toBe(
      `modbus device 'PM-14' at 192.0.2.160:502: all read attempts failed (ConnectionError: could not connect to 192.0.2.160:502); next step: check the device is powered and 192.0.2.160:502 is reachable from this gateway, then review the address and timeout_s in gateway.yaml`,
    );
    expect(by("silent").error).toContain("(timeout after 5.0s)");
    expect(by("exc02").error).toBe("ExceptionResponse(dev_id=1, function_code=131, exception_code=2)");
    expect(EXCEPTION_FC_HEX).toBe("0x83");
    expect(auditError({ key: "x" as never, label: "", case: { kind: "exception", code: 4 } })).toContain(
      "ModbusException: Modbus Error: ExceptionResponse(dev_id=1, function_code=131, exception_code=4)",
    );
    for (const k of ["refused", "silent", "exc02"]) expect(itemLine(by(k))).toContain('"value": null');
    expect(itemLine(by("ok"))).toContain('"quality": "good"');
    expect(by("silent").giveUp).toBe(giveUpSeconds({ kind: "silent" }));
    expect(METER.host).toBe("192.0.2.160");
  });

  it("finishes after the three failures; the done text does not give the 確認's answer", () => {
    const idx = (k: string) => STATES.findIndex((s) => s.key === k);
    const p = readfailProgress([
      { action: "state", to: idx("refused") },
      { action: "read" },
      { action: "state", to: idx("silent") },
      { action: "read" },
      { action: "state", to: idx("exc02") },
      { action: "read" },
    ]);
    expect(p.done).toBe(true);
    expect(READFAIL_DONE).not.toMatch(/0 kW|置き換/);
    const u = read("2-6");
    expect(u.sections.確認).toContain("0 kW");
  });
});

describe("4-5 float32", () => {
  it("answers the 予想 with the engine and keeps the figure free of the result", () => {
    expect(FLOAT32_VARIANTS.map((v) => sizeClass(swappedReading(v.value)))).toEqual(["tiny", "huge", "tiny"]);
    for (const v of FLOAT32_VARIANTS) {
      const fig = float32SheetStage(v, "predict");
      expect(fig).not.toContain(formatReading(swappedReading(v.value)));
      expect(Object.values(SIZE_TEXT).some((t) => fig.includes(t))).toBe(false);
    }
  });

  it("the touch device reads 2.36e-41 by default and 23.5 in CDAB", () => {
    expect(formatReading(readAs("ABCD").value)).toBe("2.36e-41");
    expect(readAs("ABCD").parts.kind).toBe("tiny");
    expect(readAs("CDAB").agrees).toBe(true);
    expect(["ABCD", "BADC", "DCBA"].map((o) => readAs(o as never).agrees)).toEqual([false, false, false]);
    const p = float32Progress(["ABCD", "CDAB", "BADC", "DCBA"].map((order) => ({ action: "order", order })));
    expect(p.done).toBe(true);
    expect(FLOAT32_DONE).not.toMatch(/故障|交換/);
    expect(FLOAT32_WORDS.map(([, d]) => d).join("")).not.toContain("故障");
  });

  it("asks the 予想 with values 4-4 did not show (L-300)", () => {
    const seen = new Set(VARIANT_INPUTS.map((v) => v.value));
    for (const v of FLOAT32_VARIANTS) expect(seen.has(v.value), String(v.value)).toBe(false);
  });

  it("keeps the title and goal free of the touch reading (L-197)", () => {
    const u = read("4-5");
    for (const t of [u.title, u.goal, u.can_do]) {
      expect(t).not.toMatch(/\de[-+]?\d|2\.36/);
      expect(Object.values(SIZE_TEXT).some((x) => t.includes(x))).toBe(false);
    }
    const words = FLOAT32_WORDS.map(([, d]) => d).join("");
    expect(words).toContain("1.残り");
    expect(words).toContain("−149");
  });

  it("the 確認's number comes from the engine and differs from the 予想's", () => {
    const u = read("4-5");
    expect(u.sections.確認).toContain(formatReading(swappedReading(45.6)));
    expect(u.sections.確認).not.toContain("23.5");
  });
});

describe("4-6 signed", () => {
  it("answers the 予想 with the engine", () => {
    expect(SIGNED_VARIANTS.map((v) => asInt16(v.register))).toEqual([-15, 235, -50]);
    // A negative answer is never on the figure (the register itself is the question's premise).
    for (const v of SIGNED_VARIANTS.filter((x) => asInt16(x.register) < 0))
      expect(signedSheetStage(v, "predict")).not.toContain(String(asInt16(v.register)).replace("-", "−"));
  });

  it("puts near misses inside the int16 range as the wrong choices (L-198)", () => {
    expect(SIGNED_VARIANTS.map((v) => int16Misreads(v.register))).toEqual([
      [-14, -32753],
      [-235, -32533],
      [-49, -32718],
    ]);
    for (const v of SIGNED_VARIANTS) {
      const vars = signedVars(v);
      for (const w of [vars.w1, vars.w2]) {
        const n = Number((w ?? "").replace("−", "-"));
        expect(n).toBeGreaterThanOrEqual(-32768);
        expect(n).toBeLessThanOrEqual(32767);
        expect(w).not.toBe(vars.right);
      }
    }
  });

  it("finishes after uint16, int16 and a reading with the top bit on", () => {
    const neg = READINGS.findIndex((x) => x.register >= 0x8000);
    const p = signedProgress([
      { action: "type", to: "uint16" },
      { action: "type", to: "int16" },
      { action: "row", to: neg },
    ]);
    expect(p.done).toBe(true);
    expect(SIGNED_DONE).not.toMatch(/空/);
  });

  it("the 確認's numbers come from the engine", () => {
    const u = read("4-6");
    const r = int16Register(-200);
    expect(u.sections.確認).toContain(String(r));
    expect(u.sections.確認).toContain(`${scaledInt(r, "uint16", 0.1)}℃`);
  });
});
