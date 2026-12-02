import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { findTerm } from "../../../core/glossary";
import {
  allOn,
  applyScale,
  float32Registers,
  hexBytesToNumber,
  ipv4HostCount,
  ipv4Reaches,
  toHexBytes,
} from "../../../engine";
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
import {
  FORM_SCALE,
  formulaText,
  REGISTER_MAX,
  REGISTER_VARIANTS,
  type RegisterVariant,
  readAs,
  readText,
  registerProgress,
  registerSheetTouch,
  registerVars,
} from "./register-variants";
import { ROLE_CARDS, ROLES_VARIANTS, rolesFeedback, rolesProgress, rolesVars } from "./roles-variants";
import { reach, SUBNET_VARIANTS, subnetProgress, subnetVars } from "./subnet-variants";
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
  {
    id: "1-4",
    sim: "register",
    variants: REGISTER_VARIANTS,
    vars: (v: unknown) => registerVars(v as never),
  },
  { id: "1-5", sim: "subnet", variants: SUBNET_VARIANTS, vars: (v: unknown) => subnetVars(v as never) },
  { id: "1-6", sim: "roles", variants: ROLES_VARIANTS, vars: (v: unknown) => rolesVars(v as never) },
] as const;

/** Words that let a learner spot the wrong claim without understanding it. */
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

  it("names the term in the body where it is first taught, and sums it up in 今日の用語", () => {
    const term = findTerm(unit.term_id);
    expect(term).toBeDefined();
    const word = term?.word.ja ?? "";
    // 2026-12-02: the term is named (and explained) before the 用語 step, not hidden until it.
    const body = [...(unit.intro ?? []).map((p) => p.body), unit.sections.問い, unit.sections.触る].join(
      "\n",
    );
    if (id !== "1-1" && id !== "1-6") expect(body).toContain(word);
    // 今日の用語 shows the glossary card; the old quiz (question, words, 名前) is gone from the
    // units reworked so far (1-6 still has it: it is read but not shown).
    if (id !== "1-6") {
      expect(c.term.question).toBe("");
      expect(c.term.choices).toEqual(["", "", ""]);
    }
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
    expect(verdictText(vendor, "bacnet")).toContain("直接読めません");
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

describe("1-4 register", () => {
  it("takes every number from the engine", () => {
    expect(REGISTER_MAX).toBe(65535);
    for (const v of REGISTER_VARIANTS) {
      expect(applyScale(v.raw, FORM_SCALE.x01)).toBe(v.value);
      expect(v.start).toBeLessThan(v.raw);
    }
    expect(REGISTER_VARIANTS[0]).toMatchObject({ value: 23.5, raw: 235 });
    expect(readAs(235, "x1")).toBe(235);
    expect(readText(235, "x001")).toBe("2.35");
    expect(formulaText(235, "x01")).toBe("235 × 0.1 = 23.5");
  });

  it("teaches that the scale is not sent: the 確認's answer is the claim that it is (2026-12-02)", () => {
    const u = read("1-4");
    const c = parseDrillContent(u.sections);
    expect(c.check.statements.find((s) => s.correct)?.text).toContain("一緒に送ってくる");
    expect(c.check.fix).toContain("通信では送られてきません");
    expect(c.check.whole.map((w) => w.text)).toEqual(["誤りはない", "この情報では決められない"]);
    // レジスタ, not 箱, everywhere (2026-12-02 kengo).
    const all = [...(u.intro ?? []).map((p) => p.body), ...Object.values(u.sections)].join("\n");
    expect(all).not.toContain("箱");
    // float32 is named only, never something to operate in 触る.
    expect(registerSheetTouch(REGISTER_VARIANTS[0] as RegisterVariant)).not.toContain("float32");
  });

  it("does the three tasks in order, keeps the register in 0–65535, and reads payloads defensively", () => {
    const v = { raw: 235, start: 230 };
    expect(registerProgress([], v)).toMatchObject({ raw: 230, form: "x01", reached: 0 });
    // ×1 first does not count: the order is make → ×1 → back to the datasheet's ×0.1.
    expect(registerProgress([{ action: "register", raw: 235, form: "x1" }], v).reached).toBe(0);
    const p = registerProgress(
      [
        { action: "register", raw: 235, form: "x01" },
        { action: "register", raw: 70000, form: "x1" },
        { action: "register", raw: "235", form: "bogus" },
        { action: "register", raw: 235, form: "x01" },
      ],
      v,
    );
    expect(p).toMatchObject({ raw: 235, form: "x01", reached: 3, done: true });
    const edge = registerProgress([{ action: "register", raw: 65535, form: "x01", edge: "max" }], v);
    expect(edge.atEdge).toBe("max");
  });
});

describe("1-5 subnet", () => {
  it("takes the counts and the reach from the engine", () => {
    for (const v of SUBNET_VARIANTS) {
      expect(v.hosts).toBe(ipv4HostCount(v.network));
      // the 予想's 「/ のあとの数」 option is never the answer
      expect(String(v.prefix)).not.toBe(String(v.hosts));
    }
    const r26 = reach("192.0.2", 26);
    expect(r26.net).toBe("192.0.2.0/26");
    expect(r26.broadcast).toBe("192.0.2.63");
    expect(r26.devices.filter((d) => d.hit).map((d) => d.host)).toEqual([20, 45]);
    expect(reach("192.0.2", 24).devices.every((d) => d.hit)).toBe(true);
    expect(ipv4Reaches("192.0.2.0/26", "192.0.2.200")).toBe(false);
  });

  it("states the subnet length in the 確認 (L-014)", () => {
    const c = parseDrillContent(read("1-5").sections);
    expect(c.check.asked).toContain("/26");
    expect(c.check.undecidable).toContain("/26");
  });

  it("counts a broadcast at each length once, and only at the length it was sent", () => {
    const p = subnetProgress([
      { action: "subnet", prefix: 24, send: true },
      { action: "subnet", prefix: 26 },
      { action: "subnet", prefix: 25, send: true },
      { action: "subnet", prefix: "26", send: true },
    ]);
    expect(p).toMatchObject({ prefix: 26, sentAt: null, sent: [24], done: false });
    const done = subnetProgress([
      { action: "subnet", prefix: 26, send: true },
      { action: "subnet", prefix: 24, send: true },
    ]);
    expect(done.done).toBe(true);
    expect(done.sentAt).toBe(24);
  });
});

describe("1-6 roles", () => {
  it("has the device speak first only for the Trap, and ports from the IANA registry", () => {
    expect(ROLE_CARDS.filter((c) => c.first === "device").map((c) => c.key)).toEqual(["snmptrap"]);
    const port = Object.fromEntries(ROLE_CARDS.map((c) => [c.key, c.port.split("（")[0]]));
    expect(port).toEqual({
      modbus: "TCP 502",
      snmpget: "UDP 161",
      snmptrap: "UDP 162",
      bacnet: "UDP 47808",
      opcua: "TCP 4840",
    });
    // Modbus names the old serial terms (curriculum 0-2 の3).
    expect(ROLE_CARDS[0]?.roleNote).toContain("master・slave");
  });

  it("sorts each card speaker first, then carrier, counting only the card being asked", () => {
    const p = rolesProgress([
      { action: "carry", card: "modbus", pick: "tcp" }, // speaker not picked yet: ignored
      { action: "role", card: "snmpget", pick: "gw" }, // not this card: ignored
      { action: "role", card: "modbus", pick: "device" },
      { action: "role", card: "modbus", pick: "gw" },
      { action: "carry", card: "modbus", pick: "bogus" },
    ]);
    expect(p.roles).toEqual(["modbus"]);
    expect(p.carried).toEqual([]);
    expect(p.phase).toBe("carry");
    expect(p.last?.right).toBe(true);
    const all = rolesProgress(
      ROLE_CARDS.flatMap((c) => [
        { action: "role", card: c.key, pick: c.first },
        { action: "carry", card: c.key, pick: c.carry },
      ]),
    );
    expect(all.done).toBe(true);
  });

  it("never answers with 必ず or 絶対", () => {
    for (const c of ROLE_CARDS)
      for (const right of [true, false])
        for (const phase of ["role", "carry"] as const)
          expect(rolesFeedback({ card: c, phase, right })).not.toMatch(/必ず|絶対/);
  });

  it("the 予想 answer differs by version (the Trap version asks the other way)", () => {
    expect(ROLES_VARIANTS.map((v) => rolesVars(v).right)).toEqual(["ゲートウェイ", "UPS", "ゲートウェイ"]);
  });
});
