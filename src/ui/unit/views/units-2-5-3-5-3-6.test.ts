import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { findTerm, glossary } from "../../../core/glossary";
import {
  agreesAt,
  inValidRange,
  MAX_READ_REGISTERS,
  planReadBlocks,
  registersCovered,
  requestsFor,
  roundSeconds,
  whoIs,
} from "../../../engine";
import { getUnitView } from "../registry";
import {
  BULK_DONE,
  BULK_VARIANTS,
  bulkProgress,
  bulkSheetStage,
  bulkVars,
  PER_STEPS,
  predictFits,
  roundFeedback,
  roundRows,
  TOUCH_INTERVAL,
  touchRound,
} from "./bulk-variants";
import { parseDrillContent } from "./drill/content";
import {
  ASK_MAP,
  askReply,
  DEVICE_MAP,
  ROWS,
  rowAgrees,
  VERIFY_DONE,
  VERIFY_VARIANTS,
  verifyProgress,
  verifySheetStage,
  verifyVars,
} from "./verify-variants";
import {
  DEVICES,
  DIRECT,
  RANGES,
  SUBNET,
  WHOIS_DONE,
  WHOIS_VARIANTS,
  WHOIS_WORDS,
  whoisProgress,
  whoisSheetStage,
  whoisVars,
} from "./whois-variants";
import { fill } from "./wordorder-content";
import "./index";

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  { id: "2-5", sim: "bulk", variants: BULK_VARIANTS, vars: (v: unknown) => bulkVars(v as never) },
  { id: "3-5", sim: "verify", variants: VERIFY_VARIANTS, vars: (v: unknown) => verifyVars(v as never) },
  { id: "3-6", sim: "whois", variants: WHOIS_VARIANTS, vars: (v: unknown) => whoisVars(v as never) },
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
/** Every glossary word: a term's wrong choice is none of them (one is eliminated at sight, L-157). */
const ANSWERED_BEFORE = glossary.map((e) => e.word.ja);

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

  it("has a 予想 whose answer differs between the learning versions, not given by title/goal/term", () => {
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
      // No 「〜ので、」 style reason on just one option (L-054・L-147).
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
    // L-055・L-066・L-166: the 触る screen (words, notes after a pick, done text) never says the word.
    const sheet = getUnitView(sim)?.sheetTouch?.(unit, []) ?? "";
    expect(sheet).not.toBe("");
    expect(sheet).not.toContain(c.term.word);
    expect(unit.sections.問い ?? "").not.toContain(c.term.word);
    for (const v of variants) for (const x of Object.values(vars(v))) expect(x).not.toContain(c.term.word);
    // L-013: it appears once before the term, in the 確認, with no 「語（定義）」 or 「定義（語）」.
    const check = unit.sections.確認 ?? "";
    expect(check.split(c.term.word).length - 1).toBe(1);
    expect(check).not.toMatch(new RegExp(`${c.term.word}[）)]`));
    expect(check).not.toMatch(new RegExp(`[（(]${c.term.word}`));
    // L-157: the wrong words are not words this unit's screens define, nor earlier units' answers.
    for (const w of c.term.choices.filter((x) => x !== c.term.word)) {
      expect(sheet).not.toContain(`${w}:`);
      expect(ANSWERED_BEFORE, w).not.toContain(w);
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

describe("2-5 bulk", () => {
  it("answers the 予想 with the engine: 500 points in 1 s do not fit, 60 in 5 s do", () => {
    expect(BULK_VARIANTS.map((v) => predictFits(v))).toEqual([false, true, false]);
    expect(bulkVars(BULK_VARIANTS[0] as never).answer).toContain(`${roundSeconds(500, 0.05)}秒`);
    // The figure names the premises, not the round's length.
    for (const v of BULK_VARIANTS) {
      const fig = bulkSheetStage(v, "predict");
      expect(fig).not.toContain(String(roundSeconds(v.points, 0.05)));
      expect(fig).not.toMatch(/収ま/);
    }
  });

  it("the 確認's numbers come from the engine", () => {
    const u = read("2-5");
    expect(requestsFor(300, 1)).toBe(300);
    expect(u.sections.確認).toContain(`300回・${roundSeconds(300, 0.05)}秒`);
    expect(registersCovered(MAX_READ_REGISTERS, 2)).toBeLessThan(300);
    expect(u.sections.確認).toContain(`${registersCovered(MAX_READ_REGISTERS, 2)}個まで`);
    expect(requestsFor(300, MAX_READ_REGISTERS)).toBe(3);
    const blocks = planReadBlocks(
      Array.from({ length: 300 }, (_, i) => i),
      64,
    );
    expect(u.sections.確認).toContain(`1周の要求は${blocks.length}回`);
    // The near-miss of the 予想 and the 確認 are different numbers (L-152).
    expect(u.sections.確認).not.toContain("500");
  });

  it("the knob reaches the limit and one past it; the tasks need all three", () => {
    expect(PER_STEPS).toContain(MAX_READ_REGISTERS);
    expect(PER_STEPS).toContain(MAX_READ_REGISTERS + 1);
    expect(touchRound(MAX_READ_REGISTERS + 1).reply.kind).toBe("exception");
    const idx = (p: number) => PER_STEPS.indexOf(p as never);
    const p = bulkProgress([
      { action: "round" },
      { action: "per", to: idx(64) },
      { action: "round" },
      { action: "per", to: idx(126) },
      { action: "round" },
    ]);
    expect(p.done).toBe(true);
    expect(roundFeedback(touchRound(64))).toContain("既定");
    expect(roundFeedback(touchRound(1))).toContain("26秒ごと");
    expect(roundFeedback(touchRound(10))).toContain("3秒ごと");
    expect(touchRound(1).seconds).toBeGreaterThan(TOUCH_INTERVAL);
    // 500 at 126: three refused requests, the last one (122) answered (優先2).
    const over = touchRound(MAX_READ_REGISTERS + 1);
    expect([over.refused, over.lastCount, over.delivered]).toEqual([3, 122, 122]);
    expect(roundRows(over).flat().join(" ")).toContain("122個（アドレス 378〜499）");
    // A round that overruns shows what can be sent, not only what is asked for (優先3).
    expect(roundRows(touchRound(1)).flat().join(" ")).toContain("送れるのは 20回まで");
    // Exactly 10 per second is not above lint-points' limit (優先6).
    expect(roundFeedback(touchRound(50))).toContain("まだ注意は出ません");
    // The done text does not restate the 確認's answer (L-117).
    expect(BULK_DONE).not.toMatch(/125|2回/);
  });
});

describe("3-5 verify", () => {
  it("answers the 予想 with modbusRead: a neighbour's value, or exception 02 past the end", () => {
    expect(VERIFY_VARIANTS.map((v) => askReply(v).kind)).toEqual(["value", "exception", "value"]);
    for (const v of VERIFY_VARIANTS) {
      const fig = verifySheetStage(v, "predict");
      // The figure shows the premises, not what sits at the listed address.
      const at = askReply(v);
      if (at.kind === "value") expect(fig).not.toContain(String(at.value));
      expect(fig).not.toMatch(/例外|届く/);
    }
    expect(ASK_MAP.holding_register).toBeDefined();
  });

  it("every listed value is in a plausible range; only the meter separates them", () => {
    for (const r of ROWS) {
      const v = DEVICE_MAP.holding_register?.[r.doc + 1] ?? Number.NaN;
      expect(inValidRange(v, 0, r.unit === "%" ? 100 : 50)).toBe(true);
    }
    expect(ROWS.map((r) => rowAgrees(r))).toEqual([true, false, false, false]);
    // More rows than answers (L-043): 4 rows, 2 answers.
    expect(ROWS.length).toBeGreaterThan(2);
  });

  it("the 確認 is on another device and does not mirror the 触る (L-117・L-152)", () => {
    const u = read("3-5");
    expect(u.sections.確認).toContain("AHU-1（BACnet の機器 1201）");
    expect(u.sections.確認).toContain("analog-input 3");
    expect(VERIFY_DONE).not.toMatch(/範囲/);
    expect(u.sections.確認).not.toContain("AHU-8");
  });

  it("finishes after judging all rows and finding a neighbour that agrees", () => {
    const acts: Record<string, unknown>[] = [];
    ROWS.forEach((r, i) => {
      acts.push({ action: "row", to: i }, { action: "measure" }, { action: "judge", agrees: rowAgrees(r) });
    });
    expect(verifyProgress(acts).tasks).toEqual({ judge: true, find: false });
    acts.push({ action: "row", to: 1 }, { action: "neighbour", d: 1 });
    expect(verifyProgress(acts).done).toBe(true);
    expect(agreesAt(DEVICE_MAP, 12, 16, 0.5)).toBe(true);
  });
});

describe("3-6 whois", () => {
  it("answers the 予想 with the engine; options hold the near-miss and the whole subnet", () => {
    const c = parseDrillContent(read("3-6").sections);
    for (const v of WHOIS_VARIANTS) {
      const r = whoIs(DEVICES, SUBNET, v.range);
      const vars = whoisVars(v);
      expect(vars.right).toBe(`${r.replies.length}台`);
      expect(vars.wrong1).toBe(`${r.replies.length - 1}台`);
      expect(vars.wrong2).toBe(`${r.reached.length}台`);
      expect(c.predict.options.map((o) => fill(o.text, vars))).toContain(vars.right);
      // The figure does not mark who answers.
      expect(whoisSheetStage(v, "predict")).not.toMatch(/返事/);
    }
  });

  it("keeps 1-7's AHU-1: device 1201 at 192.0.2.21", () => {
    expect(DIRECT).toMatchObject({ name: "AHU-1", instance: 1201, ip: "192.0.2.21" });
    expect(readFileSync(new URL("./address-variants.ts", import.meta.url), "utf8")).toContain(
      'ip: "192.0.2.21"',
    );
  });

  it("finishes with no range, one reply, no reply and a direct read", () => {
    const at = (lo: number | null) =>
      RANGES.findIndex((r) => (r ? r.low : null) === lo && (lo === null || r));
    const p = whoisProgress([
      { action: "whois" },
      { action: "range", to: RANGES.findIndex((r) => r?.low === r?.high && r !== null) },
      { action: "whois" },
      { action: "range", to: RANGES.findIndex((r) => r?.low === 5000) },
      { action: "whois" },
      { action: "direct" },
    ]);
    expect(at(null)).toBe(0);
    expect(p.done).toBe(true);
    expect(WHOIS_DONE).toContain("変わったのは返事をする機器の数");
    // The term's word stays off the 触る words (L-055): the product card says 「答えた機器」.
    expect(WHOIS_WORDS.map(([, d]) => d).join("")).not.toContain("I-Am");
  });
});
