import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { findTerm } from "../../../core/glossary";
import { formatDocAddress, modbusRead, modbusWireAddress, readFunctionCode } from "../../../engine";
import { getUnitView } from "../registry";
import { parseDrillContent } from "./drill/content";
import {
  MBADDRESS_DONE,
  MBADDRESS_VARIANTS,
  mbaddressProgress,
  mbaddressReply,
  mbaddressSheetTouch,
  mbaddressVars,
  registersMap,
} from "./mbaddress-variants";
import {
  AI_FC,
  deviceMap,
  MBTABLE_DONE,
  MBTABLE_VARIANTS,
  MBTABLE_WORDS,
  mbtableProgress,
  mbtableSheetTouch,
  mbtableVars,
  READ_FCS,
  replyText,
} from "./mbtable-variants";
import { fill } from "./wordorder-content";
import "./index";

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  { id: "3-2", sim: "mbtable", variants: MBTABLE_VARIANTS, vars: (v: unknown) => mbtableVars(v as never) },
  {
    id: "3-3",
    sim: "mbaddress",
    variants: MBADDRESS_VARIANTS,
    vars: (v: unknown) => mbaddressVars(v as never),
  },
] as const;

/** Words that let a learner spot the wrong claim without understanding it (as intro-units.test.ts). */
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

/** Whether `text` holds `word` as a whole number or word (so "0" is not found inside "40001"). */
const holds = (text: string, word: string) =>
  /^\d+$/.test(word) ? new RegExp(`(?<!\\d)${word}(?!\\d)`).test(text) : text.includes(word);

describe.each(UNITS)("Modbus unit $id", ({ id, sim, variants, vars }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);

  it("is a theme-3 unit with its view registered and one holdout", () => {
    expect(unit.theme).toBe(3);
    expect(unit.sim).toBe(sim);
    expect(getUnitView(sim)).toBeDefined();
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("offers わからない, and the title, goal and can_do do not give the 予想 answer", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    for (const v of variants) {
      const answer = fill(c.predict.options.find((o) => o.correct)?.text ?? "", vars(v));
      expect(answer).not.toBe("");
      for (const text of [unit.title, unit.goal, unit.can_do])
        expect(holds(text, answer), `${v.id}: ${text}`).toBe(false);
      expect(fill(c.predict.question, vars(v)).length).toBeLessThanOrEqual(40);
    }
  });

  it("has a 確認 whose wrong claim has no absolute words and no placeholders", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    expect(wrong).toBeDefined();
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
    expect(c.check.statements.length).toBeGreaterThanOrEqual(3);
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(c.check.question).toContain(`誤っている${unit.claim_noun}はどれでしょう？`);
    expect(c.check.undecidable).toMatch(/^実は、この情報で決められます。/);
    for (const t of [c.check.asked, c.check.fix, c.check.explain, ...c.check.statements.map((s) => s.text)])
      expect(t).not.toMatch(/\{\w+\}/);
  });

  it("asks for the term first, names it only after the pick, and shows the word in 触る first (L-013)", () => {
    const term = findTerm(unit.term_id);
    expect(term).toBeDefined();
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.question).not.toContain(c.term.word);
    expect(c.term.name).toMatch(new RegExp(`${c.term.word}と呼びます。$`));
    const touch =
      id === "3-2" ? MBTABLE_WORDS.map((w) => w.join("")).join("") + MBTABLE_DONE : MBADDRESS_DONE;
    expect(touch).toContain(c.term.word);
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

describe("3-2 mbtable", () => {
  const a = MBTABLE_VARIANTS[0] as (typeof MBTABLE_VARIANTS)[number];

  it("has one point per table in every version, an input register first and a holding register of the same number", () => {
    for (const v of MBTABLE_VARIANTS) {
      expect(new Set(v.points.map((p) => p.table)).size).toBe(4);
      const [first, second] = v.points;
      expect(first?.table).toBe("input_register");
      expect(second?.table).toBe("holding_register");
      expect(second?.number).toBe(first?.number);
      // Reading the input register with 03 returns the holding register silently (the 確認's mistake).
      expect(modbusRead(deviceMap(v), 3, (first?.number ?? 1) - 1).kind).toBe("value");
    }
  });

  it("the 確認 device is version a, as its register list states", () => {
    const asked = read("3-2").sections.確認;
    for (const p of a.points.filter((x) => x.table !== "coil")) expect(asked).toContain(`${p.name}は「`);
    expect(asked).toContain("入力レジスタ 5番");
    expect(asked).toContain("保持レジスタ 5番");
    expect(asked).toContain("入力ビット 3番");
    // The 確認 of 3-2 does not state the 0-based address: that is the 予想 of 3-3.
    expect(asked).not.toMatch(/アドレス \d/);
    expect(asked).toContain(`機能コード 0${readFunctionCode("input_register")}（Read Input Registers）`);
  });

  it("counts only the card being asked, in order, and reads payloads defensively", () => {
    const [p0, p1, p2, p3] = a.points;
    const acts = [
      { action: "read", card: p0?.key, fc: 4 }, // before the AI's setting is read: ignored
      { action: "read", card: p1?.key, fc: 3 }, // not the card being asked
      { action: "read", card: p0?.key, fc: AI_FC }, // the AI's setting: the holding register's value
      { action: "read", card: p0?.key, fc: "4" },
      { action: "read", card: p0?.key, fc: 3 }, // wrong again
      { action: "read", card: p0?.key, fc: 4 },
      { action: "read", card: p1?.key, fc: 1 }, // wrong: exception 02
      { action: "read", card: p1?.key, fc: 3 },
      { action: "read", card: p2?.key, fc: 2 },
      { action: "read", card: p3?.key, fc: 1 },
    ];
    const at = (n: number) => mbtableProgress(acts.slice(0, n), a);
    expect(at(1).aiRead).toBe(false);
    expect(at(1).last).toBeNull();
    expect(at(2).last).toBeNull();
    expect(at(3).aiRead).toBe(true);
    expect(at(3).last?.ai).toBe(true);
    expect(replyText(a, at(3).last as never)).toContain("AIの設定の 03（Read Holding Registers）");
    expect(replyText(a, at(3).last as never)).toContain("室温の設定値）の値 260（×0.1 で 26.0℃）");
    expect(at(4).done).toEqual([]);
    expect(at(5).last?.ai).toBeUndefined();
    expect(at(6).done).toEqual([p0?.key]);
    expect(replyText(a, at(6).last as never)).toContain("123（×0.1 で 12.3℃）");
    expect(replyText(a, at(7).last as never)).toContain("01 に 0x80 を足した 0x81");
    expect(replyText(a, at(7).last as never)).toContain("ILLEGAL DATA ADDRESS");
    expect(at(10).finished).toBe(true);
    expect(mbtableProgress([{ action: "read" }, { card: 1 }, {}], a).done).toEqual([]);
  });

  it("puts every reply of every pick in the sheet", () => {
    const sheet = mbtableSheetTouch(a);
    for (const fc of READ_FCS) expect(sheet).toContain(`${String(fc).padStart(2, "0")} を選ぶと`);
    expect(sheet).toContain("0x84");
    expect(sheet).toContain(MBTABLE_DONE);
  });
});

describe("3-2 and 3-3 together", () => {
  it("never give one device name two different register assignments (judge 3-2・3-3 (2)-1)", () => {
    const byDevice = new Map<string, Map<string, string>>();
    const note = (device: string, name: string, where: string) => {
      const m = byDevice.get(device) ?? new Map<string, string>();
      const had = m.get(name);
      if (had !== undefined) expect(where, `${device} ${name}`).toBe(had);
      for (const [n, w] of m) if (n !== name) expect(w, `${device} ${n} / ${name}`).not.toBe(where);
      m.set(name, where);
      byDevice.set(device, m);
    };
    for (const v of MBTABLE_VARIANTS)
      for (const p of v.points) note(v.device, p.name, `${p.table} ${p.number}`);
    for (const v of MBADDRESS_VARIANTS)
      for (const [table, rows] of Object.entries(v.registers))
        for (const [n, r] of Object.entries(rows ?? {})) note(v.device, r.name, `${table} ${n}`);
    // What 3-2 says a device lacks, 3-3 does not have on the same device either.
    for (const t of MBTABLE_VARIANTS)
      for (const v of MBADDRESS_VARIANTS.filter((x) => x.device === t.device))
        for (const [table, rows] of Object.entries(v.registers))
          for (const n of Object.keys(rows ?? {}))
            expect(t.points.some((p) => p.table === table && String(p.number) === n)).toBe(true);
  });
});

describe("3-3 mbaddress", () => {
  const a = MBADDRESS_VARIANTS[0] as (typeof MBADDRESS_VARIANTS)[number];

  it("takes the document numbers from the engine, one document per way of writing", () => {
    expect(a.ask.written).toBe("40001");
    expect(a.ask.address).toBe(0);
    expect(a.tasks.map((t) => t.written)).toEqual(["40002", "300003", "3"]);
    expect(a.tasks.map((t) => t.form)).toEqual(["5digit", "6digit", "zero"]);
    for (const v of MBADDRESS_VARIANTS) {
      for (const t of [v.ask, ...v.tasks])
        expect(formatDocAddress(t.table, t.address, t.form)).toBe(t.written);
      // The number one off from the right address is another point (the neighbour is visible).
      for (const t of v.tasks) {
        const off = t.form === "zero" ? t.address - 1 : t.number;
        expect(modbusRead(registersMap(v.registers), t.functionCode, off).kind, `${v.id} ${t.written}`).toBe(
          "value",
        );
      }
    }
    // §6.3 and §6.4 examples: register 108 → 107, input register 9 → 8.
    expect(MBADDRESS_VARIANTS.map((v) => [v.ask.written, v.ask.address])).toEqual([
      ["40001", 0],
      ["40108", 107],
      ["30009", 8],
    ]);
  });

  it("the 確認's numbers come from the engine", () => {
    const asked = read("3-3").sections.確認;
    expect(asked).toContain(`アドレス ${modbusWireAddress(300003).offset} を読みます`);
    expect(asked).toContain(`機能コード 0${modbusWireAddress(300003).functionCode}`);
    expect(asked).toContain(`==アドレス ${modbusWireAddress(40001).offset}==`);
  });

  it("counts a read for the document being asked only, and says when the neighbour came back", () => {
    const acts = [
      { action: "read", task: 1, address: 2 }, // not the task being asked
      { action: "read", task: 0, address: 2 }, // the 1-based number: the neighbour
      { action: "read", task: 0, address: 40002 }, // the number as written: exception 02
      { action: "read", task: 0, address: 1 },
      { action: "read", task: 1, address: 2 },
      { action: "read", task: 2, address: 2 }, // one less than the 0-based document: the neighbour
      { action: "read", task: 2, address: 3 },
    ];
    const at = (n: number) => mbaddressProgress(acts.slice(0, n), a);
    expect(at(1).reached).toBe(0);
    expect(mbaddressReply(a, at(2).last as never)).toContain("1ずれて、隣の点を読んでいます。");
    expect(mbaddressReply(a, at(3).last as never)).toContain("例外応答");
    expect(at(4).reached).toBe(1);
    expect(mbaddressReply(a, at(4).last as never)).toContain("頭の 4 は保持レジスタ");
    expect(mbaddressReply(a, at(6).last as never)).toContain("はじめから0始まりで書いています");
    expect(at(7).done).toBe(true);
    expect(
      mbaddressProgress(
        [
          { action: "read", task: 0, address: -1 },
          { action: "read", task: 0, address: 1.5 },
        ],
        a,
      ).reached,
    ).toBe(0);
  });

  it("puts the documents and the replies in the sheet", () => {
    const sheet = mbaddressSheetTouch(a);
    for (const t of a.tasks) expect(sheet).toContain(t.written);
    expect(sheet).toContain("隣の点");
    expect(sheet).toContain(MBADDRESS_DONE);
  });
});
