import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { findTerm } from "../../../core/glossary";
import { clockAt, instantOf, noticesCut, secondsToNextAsk } from "../../../engine";
import { getUnitView } from "../registry";
import {
  COMPARE_ALIASES,
  COMPARE_CARDS,
  COMPARE_DONE,
  COMPARE_VARIANTS,
  compareFeedback,
  compareProgress,
  compareSheetStage,
  compareVars,
  FIX_ROW_HINT,
  WAY_LABEL,
  WAYS,
} from "./compare-variants";
import { parseDrillContent } from "./drill/content";
import {
  ASK_READ,
  TOUCH_READ,
  TZ_CARDS,
  TZ_PICKS,
  TZ_VARIANTS,
  tzFeedback,
  tzPickLabels,
  tzPickOf,
  tzProgress,
  tzSheetStage,
  tzVars,
} from "./timezone-variants";
import { fill } from "./wordorder-content";
import "./index";

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  { id: "2-4", sim: "compare", variants: COMPARE_VARIANTS, vars: (v: unknown) => compareVars(v as never) },
  { id: "5-3", sim: "timezone", variants: TZ_VARIANTS, vars: (v: unknown) => tzVars(v as never) },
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

describe.each(UNITS)("unit $id", ({ id, sim, variants, vars }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);

  it("is a required basic unit with its view registered and one holdout", () => {
    expect(unit.level).toBe("basic");
    expect(unit.required).toBe(true);
    expect(getUnitView(sim)).toBeDefined();
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("has a 予想 whose answer differs between the learning versions, not given by title/goal/term", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    const right = c.predict.options.find((o) => o.correct)?.text ?? "";
    const learning = variants.filter((v) => !("holdout" in v && v.holdout));
    const answers = new Set(learning.map((v) => fill(right, vars(v))));
    expect(answers.size).toBeGreaterThan(1);
    for (const v of variants) {
      const q = fill(c.predict.question, vars(v));
      expect([...q].length, q).toBeLessThanOrEqual(40);
      expect(q).not.toMatch(/\{/);
      const a = fill(right, vars(v));
      for (const text of [unit.title, unit.goal, unit.can_do]) expect(text).not.toContain(a);
      // The wrong options are different from the right one.
      const opts = c.predict.options.map((o) => fill(o.text, vars(v)));
      expect(new Set(opts).size).toBe(opts.length);
    }
    for (const text of [unit.title, unit.goal, unit.can_do]) expect(text).not.toContain(c.term.word);
  });

  it("has a 確認 whose answer has one concrete error and no absolute words", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
    const reason = (t: string) => /ので、/.test(t);
    if (wrong && reason(wrong.text))
      expect(c.check.statements.filter((s) => reason(s.text)).length).toBeGreaterThan(1);
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(c.check.undecidable).toMatch(/^実は、この情報で決められます。/);
  });

  it("asks for the term with a question; the term is shown once before, not beside its definition", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).not.toContain(c.term.word);
    const sheet = getUnitView(sim)?.sheetTouch?.(unit, []) ?? "";
    const before = `${sheet}\n${unit.sections.確認 ?? ""}`;
    for (const part of c.term.word.split("と")) expect(before).toContain(part);
    // L-055: no 「語（定義）」 or 「定義（語）」 on the screens before the term.
    for (const part of c.term.word.split("と")) {
      expect(before).not.toMatch(new RegExp(`${part}[）)]`));
      expect(before).not.toMatch(new RegExp(`[（(]${part}`));
    }
  });

  it("never calls a Trap or a notification a 返事 (L-044)", () => {
    const texts = [
      ...Object.values(unit.sections),
      getUnitView(sim)?.sheetTouch?.(unit, []) ?? "",
      ...variants.flatMap((v) => Object.values(vars(v))),
    ].join("\n");
    expect(texts).not.toMatch(/(Trap|通知|知らせ)(の|が|で)返事/);
  });
});

describe("2-4 compare", () => {
  it("answers the 予想 with the engine: COV and Trap miss the cut, polling finds it", () => {
    const by = Object.fromEntries(COMPARE_VARIANTS.map((v) => [v.way, noticesCut(v.scene)]));
    expect(by).toEqual({ cov: false, poll: true, trap: false });
    const cov = COMPARE_VARIANTS.find((v) => v.way === "cov");
    if (!cov) throw new Error("no cov version");
    expect(compareVars(cov).answer).toContain(`${(secondsToNextAsk(cov.scene) ?? 0) / 60}分後`);
    // The figure names the premises, not the answer.
    for (const v of COMPARE_VARIANTS) expect(compareSheetStage(v, "predict")).not.toMatch(/気づ/);
  });

  it("has more cards than cells; each row's last card goes to a column already filled", () => {
    expect(COMPARE_CARDS.length).toBeGreaterThan(9);
    for (const row of ["who", "miss", "fix"] as const) {
      const cards = COMPARE_CARDS.filter((x) => x.row === row);
      expect(new Set(cards.map((x) => x.way)).size).toBe(WAYS.length);
      const last = cards.at(-1);
      expect(cards.slice(0, -1).some((x) => x.way === last?.way)).toBe(true);
    }
  });

  it("cards do not carry the column names (L-098)", () => {
    for (const card of COMPARE_CARDS) for (const w of WAYS) expect(card.text).not.toContain(WAY_LABEL[w]);
  });

  it("places cards in order, and a wrong pick keeps the card", () => {
    const first = COMPARE_CARDS[0];
    if (!first) throw new Error("no card");
    const other = WAYS.find((w) => w !== first.way) ?? "trap";
    const p = compareProgress([{ action: "place", card: first.key, pick: other }]);
    expect(p.placed).toEqual([]);
    expect(p.last?.right).toBe(false);
    const all = compareProgress(COMPARE_CARDS.map((x) => ({ action: "place", card: x.key, pick: x.way })));
    expect(all.done).toBe(true);
    for (const x of COMPARE_CARDS)
      expect(compareFeedback({ card: x, pick: x.way, right: true })).toMatch(/^そうです。/);
  });

  it("keeps the earlier units' devices: AHU-1 還気温度 (2-1, 2-2) and UPS-1 (2-3)", () => {
    expect(read("2-1").sections.確認).toContain("AHU-1 の還気温度");
    expect(read("2-3").sections.触る).toContain("UPS-1");
    // The aliases give the Web shapes without the term's words (L-055); the done text uses them once.
    expect(COMPARE_ALIASES.map(([, b]) => b).join("")).not.toMatch(/プル|プッシュ/);
    // The term's words are not in the done text; they appear once at the end of the 確認's 解説 (L-151).
    expect(COMPARE_DONE).not.toMatch(/プッシュ|プル/);
    expect(read("2-4").sections.確認?.match(/プッシュ/g)).toHaveLength(1);
    expect(COMPARE_DONE).toContain("900秒");
    expect(read("2-4").sections.触る).toContain(FIX_ROW_HINT);
  });
});

describe("5-3 timezone", () => {
  it("the 確認's 22:05 and 04:05Z come from the engine", () => {
    const u = read("5-3");
    expect(clockAt(instantOf("2026-11-30T13:05:00Z"), 540)).toBe("22:05");
    // The 確認's error is the direction (+9 h instead of −9 h), not the 予想's 「Z on Japan time」.
    expect(clockAt(instantOf("2026-11-30T22:05:00Z"), 540)).toBe("07:05");
    expect(u.sections.確認).toContain("9時間足して 2026-11-30T22:05:00Z");
    expect(u.sections.確認).not.toContain("2026-11-30T13:05:00Z");
    expect(u.sections.確認).toContain("2026-11-30T04:05:00Z");
    // UTC is said once before the term, in the 確認's wrong option only (L-055).
    expect(u.sections.確認?.match(/UTC/g)).toHaveLength(1);
    expect(ASK_READ).toBe("2026-11-30T13:05:00+09:00");
  });

  it("the 予想's read is not a 触る card's read (L-143)", () => {
    expect(TOUCH_READ).not.toBe(ASK_READ);
    for (const v of TZ_VARIANTS) expect(TZ_CARDS.map((x) => x.written)).not.toContain(v.written);
    // The figure shows the read time and the written text, not where the point lands on the graph.
    for (const v of TZ_VARIANTS) {
      const fig = tzSheetStage(v, "predict");
      expect(fig).not.toContain("並");
      expect(fig).not.toContain("22:05");
    }
  });

  it("has more cards than answers; every answer is used and the last card's answer came before", () => {
    const picks = TZ_CARDS.map(tzPickOf);
    expect(TZ_CARDS.length).toBeGreaterThan(TZ_PICKS.length);
    expect(new Set(picks)).toEqual(new Set(TZ_PICKS));
    expect(picks.slice(0, -1)).toContain(picks.at(-1));
    const labels = Object.values(tzPickLabels());
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("places cards in order and explains each", () => {
    const all = tzProgress(TZ_CARDS.map((x) => ({ action: "place", card: x.key, pick: tzPickOf(x) })));
    expect(all.finished).toBe(true);
    for (const x of TZ_CARDS)
      expect(tzFeedback({ card: x, pick: tzPickOf(x), right: true })).toMatch(/^そうです。/);
    const product = TZ_CARDS.find((x) => x.key === "product");
    expect(product && tzFeedback({ card: product, pick: "same", right: true })).toContain("時差 0 にそろえ");
    for (const x of TZ_CARDS)
      expect(tzFeedback({ card: x, pick: tzPickOf(x), right: true })).not.toContain("UTC");
  });
});
