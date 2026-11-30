import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { findTerm } from "../../../core/glossary";
import { createLogStore } from "../../../core/log";
import { ADDRESS_VARIANTS, PROTOCOLS } from "./address-variants";
import { parseDrillContent } from "./drill/content";
import { drillState, indexOf, variantForAttempt } from "./drill/state";
import { NETCHECK_VARIANTS } from "./netcheck-variants";
import { fieldsFor, PAYLOAD_VARIANTS } from "./payload-variants";
import { fill } from "./wordorder-content";

const read = (id: string) =>
  parseUnit(`${id}.md`, readFileSync(new URL(`../../../../content/units/${id}.md`, import.meta.url), "utf8"));

function store() {
  let t = Date.UTC(2026, 10, 30);
  let n = 0;
  return createLogStore({
    storage: null,
    now: () => {
      t += 1000;
      return new Date(t);
    },
    randomId: () => `e${++n}`,
  });
}

const UNITS = [
  { id: "1-7", sim: "address", variants: ADDRESS_VARIANTS },
  { id: "1-8", sim: "payload", variants: PAYLOAD_VARIANTS },
  { id: "1-9", sim: "netcheck", variants: NETCHECK_VARIANTS },
] as const;

describe.each(UNITS)("unit $id content", ({ id, sim, variants }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);

  it("uses its view and a glossary term among the 3 choices", () => {
    expect(unit.sim).toBe(sim);
    const term = findTerm(unit.term_id);
    expect(term).toBeDefined();
    expect(c.term.choices).toHaveLength(3);
    expect(c.term.word).toBe(term?.word.ja);
    expect(c.term.question).toMatch(/何と呼ぶでしょう？$/);
    expect(c.term.question).not.toContain(c.term.word);
    expect(c.term.name).toMatch(new RegExp(`^.*${c.term.word}.*と呼びます。$`));
    expect(c.term.canDo).toContain("指摘できます");
  });

  it("has 3–4 claims with one wrong, and versions matching the frontmatter", () => {
    expect(c.check.statements.length).toBeGreaterThanOrEqual(3);
    expect(c.check.statements.length).toBeLessThanOrEqual(4);
    expect(c.check.whole.length).toBeGreaterThanOrEqual(1);
    expect([...c.check.statements, ...c.check.whole].filter((x) => x.correct)).toHaveLength(1);
    expect(c.check.question).toContain(`誤っている${unit.claim_noun}はどれでしょう？`);
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("fills every placeholder for every version", () => {
    const texts = [
      c.predict.question,
      c.predict.answer,
      c.touch.instruction,
      c.check.asked,
      c.check.fix,
      c.check.explain,
      ...c.check.statements.map((s) => s.text),
    ];
    for (const v of variants) {
      // biome-ignore lint/suspicious/noExplicitAny: each unit's vars are checked by its own view
      const vars = (VARS as any)[sim](v) as Record<string, string>;
      for (const t of texts) expect(fill(t, vars)).not.toMatch(/\{\w+\}/);
    }
  });
});

const VARS = {
  address: (v: (typeof ADDRESS_VARIANTS)[number]) => ({
    point: v.point,
    point_id: v.pointId,
    doc: String(v.modbus.docAddress),
    wire: String(v.wire),
    object: v.object,
    nodeid: v.nodeId,
    oid: v.oid,
  }),
  payload: (v: (typeof PAYLOAD_VARIANTS)[number]) => ({
    point: v.point,
    point_id: v.pointId,
    value: v.shown,
    unit: v.unit,
    gateway_ts: v.gatewayTs,
    clock: v.clock,
  }),
  netcheck: (v: (typeof NETCHECK_VARIANTS)[number]) => ({
    net: v.net,
    broadcast: v.broadcast,
    hosts: String(v.hosts),
  }),
};

describe("versions are computed by the engine", () => {
  it("1-7 addresses", () => {
    const a = ADDRESS_VARIANTS[0];
    expect(a?.wire).toBe(100);
    expect(a?.object).toBe("analog-input,3");
    expect(a?.nodeId).toBe("ns=2;s=AHU-1.RA-T");
    expect(a?.oid).toBe("1.3.6.1.2.1.33.1.2.7.0");
    expect(ADDRESS_VARIANTS[2]?.wire).toBe(200);
    expect(ADDRESS_VARIANTS[2]?.nodeId).toBe("ns=4;i=6012");
    for (const v of ADDRESS_VARIANTS) expect(Object.keys(v.addresses)).toEqual([...PROTOCOLS]);
  });
  it("1-8 payloads", () => {
    const a = PAYLOAD_VARIANTS[0];
    expect(a?.shown).toBe("23.5");
    expect(a?.gatewayTs).toBe("2026-11-30T13:05:00+09:00");
    expect(PAYLOAD_VARIANTS[1]?.gatewayTs).toBe("2026-12-01T08:40:00+09:00");
    expect(fieldsFor(0)).toEqual(["value"]);
    expect(fieldsFor(4)).toEqual(["value", "point_id", "unit", "gateway_ts"]);
    expect(fieldsFor(9)).toHaveLength(4);
  });
  it("1-9 networks", () => {
    expect(NETCHECK_VARIANTS.map((v) => [v.broadcast, v.hosts])).toEqual([
      ["192.0.2.255", 254],
      ["198.51.100.127", 126],
      ["203.0.113.63", 62],
      ["198.51.100.255", 126],
    ]);
  });
});

describe("drill state", () => {
  const u = "1-7";
  it("starts fresh per attempt and rotates learning versions, never the holdout", () => {
    expect(variantForAttempt(ADDRESS_VARIANTS, 0).id).toBe("1-2-a");
    expect(variantForAttempt(ADDRESS_VARIANTS, 3).id).toBe("1-2-c");
    expect(variantForAttempt(ADDRESS_VARIANTS, 4).id).toBe("1-2-a");
    const s = store();
    s.append({ type: "unit_started", unit_id: u });
    s.append({ type: "prediction", unit_id: u, payload: { choice: "1", sure: true } });
    s.append({ type: "sim_action", unit_id: u, payload: { action: "protocol", protocol: "bacnet" } });
    s.append({ type: "check_answer", unit_id: u, payload: { answer: "statement-0", correct: false } });
    s.append({ type: "check_answer", unit_id: u, payload: { answer: "undecidable", correct: false } });
    s.append({ type: "check_answer", unit_id: u, payload: { answer: "statement-2", correct: true } });
    let st = drillState(s.all(), u, ADDRESS_VARIANTS, "T1-POINTADDR-01");
    expect(st.prediction).toEqual({ choice: 1, sure: true });
    expect(st.actions).toHaveLength(1);
    expect(st.checkedOk).toEqual([0]);
    expect(st.wholeTried).toEqual(["undecidable"]);
    expect(st.fixed).toBe(true);
    expect(st.wrongAnswers).toBe(2);
    expect(st.termAdded).toBe(false);

    s.append({ type: "term_added", unit_id: u, payload: { term_id: "T1-POINTADDR-01", mode: "chip" } });
    s.append({ type: "unit_completed", unit_id: u });
    s.append({ type: "unit_started", unit_id: u });
    st = drillState(s.all(), u, ADDRESS_VARIANTS, "T1-POINTADDR-01");
    expect(st.attempt).toBe(2);
    expect(st.variant.id).toBe("1-2-b");
    expect(st.prediction).toBeNull();
    expect(st.actions).toHaveLength(0);
    expect(st.fixed).toBe(false);
    // The term stays learned across attempts.
    expect(st.termAdded).toBe(true);
  });

  it("reads odd payloads without throwing", () => {
    const s = store();
    s.append({ type: "unit_started", unit_id: u });
    s.append({ type: "prediction", unit_id: u, payload: { choice: { toString: 1 }, sure: "yes" } });
    s.append({ type: "check_answer", unit_id: u, payload: { answer: { x: 1 }, correct: "true" } });
    s.append({ type: "sim_action", unit_id: u, payload: { action: 5 } });
    const st = drillState(s.all(), u, ADDRESS_VARIANTS, "T1-POINTADDR-01");
    expect(st.prediction).toBeNull();
    expect(st.fixed).toBe(false);
    expect(st.wholeTried).toEqual([]);
    expect(st.actions).toEqual([]);
    expect(indexOf("2")).toBe(2);
    expect(indexOf("-1")).toBeNull();
    expect(indexOf(1.5)).toBeNull();
  });
});
