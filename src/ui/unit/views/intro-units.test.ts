import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { findTerm } from "../../../core/glossary";
import { allOn, hexBytesToNumber, toHexBytes } from "../../../engine";
import { getUnitView } from "../registry";
import { BITS_VARIANTS, bitsProgress, bitsVars } from "./bits-variants";
import { parseDrillContent } from "./drill/content";
import { PATH_TARGET_TEXT, PATH_TARGETS, PATH_VARIANTS, pathProgress, pathVars } from "./path-variants";
import {
  CARDS,
  judge,
  matchProgress,
  PROTO_KEYS,
  PROTOCOLS_VARIANTS,
  PROTOS,
  protocolsVars,
  verdictText,
} from "./protocols-variants";
import { fill } from "./wordorder-content";
import "./index";

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

const UNITS = [
  { id: "1-1", sim: "path", variants: PATH_VARIANTS, vars: (v: unknown) => pathVars(v as never) },
  {
    id: "1-2",
    sim: "protocols",
    variants: PROTOCOLS_VARIANTS,
    vars: (v: unknown) => protocolsVars(v as never),
  },
  { id: "1-3", sim: "bits", variants: BITS_VARIANTS, vars: (v: unknown) => bitsVars(v as never) },
] as const;

/** Words that let a learner spot the wrong claim without understanding it. */
const ABSOLUTE = ["すべて", "全て", "必ず", "ゼロ", "だけ", "どれも", "絶対", "常に", "一切", "決して"];

describe.each(UNITS)("入門 unit $id", ({ id, sim, variants, vars }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);

  it("is a theme-1 unit in the new numbering, with its view registered", () => {
    expect(unit.theme).toBe(1);
    expect(unit.content_ver).toBe(3);
    expect(unit.sim).toBe(sim);
    expect(getUnitView(sim)).toBeDefined();
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("offers わからない in the 予想, and the goal and can_do do not give its answer", () => {
    expect(c.predict.options.at(-1)?.text).toBe("わからない");
    expect(c.predict.options.at(-1)?.correct).toBe(false);
    const bare = (t: string) => t.replace(/^[①-④]/, "");
    for (const v of variants) {
      const opts = c.predict.options.slice(0, -1).map((o) => bare(fill(o.text, vars(v))));
      const answer = bare(fill(c.predict.options.find((o) => o.correct)?.text ?? "", vars(v)));
      expect(answer).not.toBe("");
      for (const text of [unit.goal, unit.can_do]) {
        // Naming every option (1-2 lists all four protocols) does not single out the answer.
        if (opts.every((o) => text.includes(o))) continue;
        expect(text, `${v.id}: ${answer}`).not.toContain(answer);
      }
      // 1-2: the goal never pairs the asked device with its protocol.
      const device = (vars(v) as Record<string, string | undefined>).device;
      if (device) expect(unit.goal).not.toContain(device);
    }
  });

  it("has a 確認 whose wrong claim has no absolute words", () => {
    const wrong = c.check.statements.find((s) => s.correct);
    expect(wrong).toBeDefined();
    for (const w of ABSOLUTE) expect(wrong?.text, w).not.toContain(w);
    expect(c.check.statements.length).toBeGreaterThanOrEqual(3);
    expect(c.check.question).toContain(`誤っている${unit.claim_noun}はどれでしょう？`);
    expect(c.check.fix).toContain("==");
    // Reviews show the 確認 as written: no placeholders there.
    for (const t of [c.check.asked, c.check.fix, c.check.explain, ...c.check.statements.map((s) => s.text)])
      expect(t).not.toMatch(/\{\w+\}/);
  });

  it("asks for the term first and names it only after the pick", () => {
    const term = findTerm(unit.term_id);
    expect(term).toBeDefined();
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.question).not.toContain(c.term.word);
    expect(c.term.name).toMatch(new RegExp(`${c.term.word}と呼びます。$`));
    expect(c.term.canDo).toContain("指摘できます");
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

describe("1-1 path", () => {
  it("draws 4 points and 3 segments named A–C plus the outbox", () => {
    expect(PATH_TARGETS).toEqual(["A", "B", "C", "outbox"]);
  });

  it("does not promise that the outbox never loses a value (retention and size caps)", () => {
    const outbox = PATH_TARGET_TEXT.outbox.role;
    expect(outbox).toContain("上限");
    expect(outbox).not.toContain("そのため、切れていた間の値も失われません");
  });

  it("counts each target once, keeps the last tap, and ignores broken payloads", () => {
    const p = pathProgress([
      { action: "look", target: "B" },
      { action: "look", target: "B" },
      { action: "look", target: 3 },
      { action: "nope", target: "A" },
      { action: "look", target: "Z" },
    ]);
    expect(p.seen).toEqual(["B"]);
    expect(p.current).toBe("B");
    expect(p.next).toBe("A");
    expect(p.done).toBe(false);
    const all = pathProgress(PATH_TARGETS.map((t) => ({ action: "look", target: t })));
    expect(all.done).toBe(true);
    expect(all.next).toBeNull();
  });
});

describe("1-2 protocols", () => {
  it("accepts the common protocol, a second common one, and nothing else", () => {
    const meter = CARDS.find((c) => c.key === "meter");
    if (!meter) throw new Error("no meter");
    expect(judge(meter, "modbus")).toBe("best");
    expect(judge(meter, "bacnet")).toBe("ok");
    expect(judge(meter, "snmp")).toBe("no");
    const vendor = CARDS.find((c) => c.key === "vendor");
    if (!vendor) throw new Error("no vendor");
    expect(judge(vendor, "via")).toBe("best");
    expect(verdictText(vendor, "bacnet")).toContain("そのまま読めません");
  });

  it("takes Modbus as the PLC's common protocol and OPC UA as also fine (judge (2)-3)", () => {
    const plc = CARDS.find((c) => c.key === "plc");
    if (!plc) throw new Error("no plc");
    expect(judge(plc, "modbus")).toBe("best");
    expect(judge(plc, "opcua")).toBe("ok");
    // The two descriptions no longer say the same thing.
    expect(PROTOS.modbus.where).not.toBe(PROTOS.opcua.where);
    expect(PROTOS.modbus.where).toContain("PLC");
  });

  it("keeps 「どれでもない」 apart from the four protocols", () => {
    expect(PROTO_KEYS).toEqual(["bacnet", "modbus", "opcua", "snmp"]);
    expect(PROTOS.via.name).toBe("どれでもない（変換器が要る）");
  });

  it("says 「多い」, never 「必ず」", () => {
    for (const k of Object.keys(PROTOS)) expect(PROTOS[k as keyof typeof PROTOS].where).not.toContain("必ず");
    for (const c of CARDS)
      for (const k of Object.keys(PROTOS)) expect(verdictText(c, k as never)).not.toContain("必ず");
  });

  it("matches the cards in order and only counts the card being asked", () => {
    const p = matchProgress([
      { action: "match", card: "meter", pick: "modbus" }, // not asked yet: ignored
      { action: "match", card: "ahu", pick: "snmp" },
      { action: "match", card: "ahu", pick: "bacnet" },
      { action: "match", card: "meter", pick: "bogus" },
    ]);
    expect(p.matched).toEqual({ ahu: "bacnet" });
    expect(p.current?.key).toBe("meter");
    const all = matchProgress(CARDS.map((c) => ({ action: "match", card: c.key, pick: c.best })));
    expect(all.done).toBe(true);
  });

  it("each 予想 version has one right and two wrong protocols", () => {
    for (const v of PROTOCOLS_VARIANTS) {
      const card = CARDS.find((c) => c.key === v.card);
      expect(card).toBeDefined();
      for (const w of v.wrong) expect(judge(card as never, w)).toBe("no");
    }
  });
});

describe("1-3 bits", () => {
  it("takes every number from the engine", () => {
    for (const v of BITS_VARIANTS) {
      expect(v.allOn).toBe(allOn(v.n));
      expect(v.patterns).toBe(v.allOn + 1);
      v.targets.forEach((t, i) => {
        expect(v.targetHex[i]).toBe(toHexBytes(t, 2));
        expect(hexBytesToNumber(v.targetHex[i] ?? "")).toBe(t);
      });
    }
    expect(BITS_VARIANTS[0]?.targetHex).toEqual(["00 FF", "01 00"]);
  });

  it("states the byte order in the 確認, and the 決められない reply points to it (judge (2)-5)", () => {
    const c = parseDrillContent(read("1-3").sections);
    expect(c.check.asked).toContain("前のバイトが上位");
    expect(c.check.undecidable).toContain("前のバイトが上位");
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
  });

  it("reaches the targets in order and reads payloads defensively", () => {
    const targets = [255, 256];
    expect(bitsProgress([{ action: "bits", value: 256 }], targets).reached).toBe(0);
    const p = bitsProgress(
      [
        { action: "bits", value: 255 },
        { action: "bits", value: "256" },
        { action: "bits", value: 70000 },
        { action: "bits", value: 256 },
      ],
      targets,
    );
    expect(p).toEqual({ value: 256, reached: 2, done: true });
  });
});
