import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { findTerm } from "../../../core/glossary";
import { formatGap, hiddenFailures, sendSeries, tsGapSeconds } from "../../../engine";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import {
  lastItemJson,
  QUALITY_VARIANTS,
  QUALITY_WORDS,
  qualityProgress,
  qualitySheetTouch,
  qualityVars,
  TASKS,
  taskText,
} from "./quality-variants";
import {
  checkTimes,
  TIMES_VARIANTS,
  TIMES_WORDS,
  TS_CARDS,
  timeRows,
  timesProgress,
  timesSheetTouch,
  timesVars,
  WAITS,
} from "./timestamps-variants";
import { fill } from "./wordorder-content";
import "./index";

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  { id: "5-1", sim: "quality", variants: QUALITY_VARIANTS, vars: (v: unknown) => qualityVars(v as never) },
  { id: "5-2", sim: "timestamps", variants: TIMES_VARIANTS, vars: (v: unknown) => timesVars(v as never) },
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

describe.each(UNITS)("theme-5 unit $id", ({ id, sim, variants, vars }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);

  it("is a required basic theme-5 unit with its view registered", () => {
    expect(unit.theme).toBe(5);
    expect(unit.level).toBe("basic");
    expect(unit.required).toBe(true);
    expect(getUnitView(sim)).toBeDefined();
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("offers わからない, and the title, goal and can_do do not give the 予想 answer", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    for (const v of variants) {
      const answer = fill(c.predict.options.find((o) => o.correct)?.text ?? "", vars(v));
      expect(answer).not.toBe("");
      for (const text of [unit.title, unit.goal, unit.can_do]) expect(text).not.toContain(answer);
    }
  });

  it("has a 確認 whose wrong claim has no absolute words, and a correct claim that has one", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
    expect(c.check.statements.some((s) => !s.correct && ABSOLUTE.some((w) => s.text.includes(w)))).toBe(true);
    expect(c.check.question).toContain(`誤っている${unit.claim_noun}はどれでしょう？`);
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(c.check.undecidable).toMatch(/^実は、この情報で決められます。/);
    for (const t of [c.check.asked, c.check.fix, c.check.explain, ...c.check.statements.map((s) => s.text)])
      expect(t).not.toMatch(/\{\w+\}/);
  });

  it("asks for the term first, and shows the word on the 触る screen before (L-013)", () => {
    const term = findTerm(unit.term_id);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/(何と呼ぶ|何という名前で書く)でしょう？$/);
    expect(c.term.question).not.toContain(c.term.word);
    expect(c.term.name).toMatch(new RegExp(`${c.term.word} ?と呼びます。$`));
    const [q, t] = [QUALITY_VARIANTS[0], TIMES_VARIANTS[0]];
    if (!q || !t) throw new Error("no variant");
    const sheet = id === "5-1" ? qualitySheetTouch(q) : timesSheetTouch(t);
    for (const part of c.term.word.split("・")) expect(sheet).toContain(part);
  });

  it("fills every placeholder for every version", () => {
    const texts = [
      c.predict.question,
      c.predict.answer,
      c.touch.instruction,
      ...c.predict.options.map((o) => o.text),
    ];
    for (const v of variants) for (const t of texts) expect(fill(t, vars(v))).not.toMatch(/\{\w+\}/);
  });
});

describe("5-1 quality", () => {
  it("fills the last good value without a quality, or sends null with comm_error / bad", () => {
    for (const v of QUALITY_VARIANTS) {
      const fillItems = sendSeries(v.values, v.faultFrom, "comm", "fill");
      expect(fillItems.slice(v.faultFrom).every((s) => s.value === v.lastGood && !s.quality)).toBe(true);
      expect(JSON.parse(lastItemJson(v, "comm", "quality"))).toMatchObject({
        value: null,
        quality: "comm_error",
      });
      expect(JSON.parse(lastItemJson(v, "sensor", "quality"))).toMatchObject({ value: null, quality: "bad" });
      expect(JSON.parse(lastItemJson(v, "comm", "fill"))).not.toHaveProperty("quality");
      expect(taskText("comm_fill", v).done).toContain(
        `${hiddenFailures(v.values, v.faultFrom, "comm", "fill")} 回`,
      );
    }
  });

  it("does the tasks in order and reads payloads defensively", () => {
    const p = qualityProgress([
      { action: "mode", mode: "quality" },
      { action: "fault", fault: "comm" }, // comm + quality first does not count
      { action: "mode", mode: "fill" },
      { action: "mode", mode: "quality" },
      { action: "fault", fault: "bogus" },
      { action: "fault", fault: "sensor" },
    ]);
    expect(p.reached).toBe(TASKS.length);
    expect(p.done).toBe(true);
    expect(qualityProgress([{ action: "fault" }, { nonsense: 1 }]).reached).toBe(0);
  });

  it("puts the JSON sent into the sheet, and the texts shown after a task below the tasks", () => {
    const v = QUALITY_VARIANTS[0];
    if (!v) throw new Error("no variant");
    const sheet = qualitySheetTouch(v);
    expect(sheet).toContain(lastItemJson(v, "none", "fill"));
    expect(sheet).toContain(lastItemJson(v, "comm", "quality"));
    const after = sheet.indexOf("ためしたあとに出る文");
    expect(after).toBeGreaterThan(sheet.indexOf(`3. ${taskText("sensor_quality", v).title}`));
    expect(sheet.indexOf(taskText("comm_fill", v).done)).toBeGreaterThan(after);
    const t = TIMES_VARIANTS[0];
    if (!t) throw new Error("no variant");
    const ts = timesSheetTouch(t);
    const chosen = ts.indexOf("選んだあとに出る文");
    expect(chosen).toBeGreaterThan(ts.indexOf("機器が付けた時刻は、値と一緒に来る？"));
    for (const c of TS_CARDS) expect(ts.indexOf(c.note)).toBeGreaterThan(chosen);
  });

  it("says null is not 0, and names the product's four qualities", () => {
    const words = Object.fromEntries(QUALITY_WORDS);
    expect(words.null).toContain("0 とは違います");
    expect(words["品質（quality）"]).toContain("good・uncertain・bad・comm_error");
  });
});

describe("5-2 timestamps", () => {
  it("moves only received_ts with the outbox wait", () => {
    for (const v of TIMES_VARIANTS) {
      const a = timeRows(v, 0);
      const b = timeRows(v, v.delay);
      expect(b[0]?.iso).toBe(a[0]?.iso);
      expect(b[1]?.iso).toBe(a[1]?.iso);
      expect(tsGapSeconds(a[2]?.iso ?? "", b[2]?.iso ?? "")).toBe(v.delay * 60);
      expect(b[0]?.fromRead).toBe(`読んだ時刻から ${formatGap(-v.sourceAgeS)}`);
      expect((WAITS as readonly number[]).includes(v.delay)).toBe(true);
    }
  });

  it("matches the 確認's scene: read 10:05:00, received after 1 hour", () => {
    expect(checkTimes()).toEqual({ read: "10:05:00", received: "11:05:02" });
    const c = parseDrillContent(read("5-2").sections).check;
    expect(c.asked).toContain("10:05:00");
    expect(c.asked).toContain("1時間");
  });

  it("only OPC UA brings a date; Modbus and the SNMP Get bring none; a Trap brings the uptime", () => {
    expect(Object.fromEntries(TS_CARDS.map((c) => [c.key, c.brings]))).toEqual({
      opcua: "date",
      modbus: "none",
      snmpget: "none",
      trap: "uptime",
    });
  });

  it("has more cards than answers, the Trap not last, and never calls a Trap a reply (2-3)", () => {
    expect(TS_CARDS.length).toBeGreaterThan(new Set(TS_CARDS.map((c) => c.brings)).size);
    expect(TS_CARDS.at(-1)?.key).not.toBe("trap");
    const trap = TS_CARDS.find((c) => c.key === "trap");
    expect(trap?.retry).not.toContain("返事");
    expect(trap?.retry).toContain("知らせ");
    for (const c of TS_CARDS) expect(c.note).not.toContain("管理部");
    // 機能コード is introduced by 3-2; here it is always said with what it reads.
    expect(TS_CARDS.find((c) => c.key === "modbus")?.proto).toContain("保持レジスタを読む機能コード 03");
    expect(TS_CARDS.map((c) => c.note).join("")).not.toContain("FC03");
  });

  it("asks the cards only after the wait, in order, reading payloads defensively", () => {
    const v = TIMES_VARIANTS[0];
    if (!v) throw new Error("no variant");
    expect(timesProgress([{ action: "brings", card: "opcua", pick: "date" }], v).sorted).toEqual([]);
    const p = timesProgress(
      [
        { action: "wait", wait: 60 },
        { action: "brings", card: "modbus", pick: "none" }, // not the card asked
        { action: "brings", card: "opcua", pick: "none" },
        { action: "brings", card: "opcua", pick: "date" },
        { action: "brings", card: "trap", pick: "uptime" },
        { action: "wait", wait: 7 },
        { action: "brings", card: "modbus", pick: "none" },
        { action: "brings", card: "snmpget", pick: "none" },
      ],
      v,
    );
    expect(p.sorted).toEqual(["opcua", "trap", "modbus", "snmpget"]);
    expect(p.wait).toBe(60);
    expect(p.done).toBe(true);
  });

  it("defines gateway_ts as the read time, as 1-8, 2-3 and 5-1 use it", () => {
    const words = Object.fromEntries(TIMES_WORDS);
    expect(words.gateway_ts).toContain("ゲートウェイが読んだ（読みに行った）時刻");
    expect(words.gateway_ts).toContain("Trap ならゲートウェイに届いた時刻");
    expect(words.gateway_ts).toContain("読めなかった回も");
    expect(words.received_ts).toContain("クラウドが受けた時刻");
    expect(words.source_ts).toContain("SourceTimestamp");
  });
});
