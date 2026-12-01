import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUnit } from "../../../content";
import { ABSOLUTE_NEGATIVES } from "../../../content/checks";
import { findTerm } from "../../../core/glossary";
import { jsonV1Key, POINTS_CSV_COLUMNS } from "../../../engine";
import { getUnitView } from "../registry";
import { ADDRESS_VARIANT_INPUTS } from "./address-variants";
import { DIAG_SCENES, PREDICT_DEVICE } from "./diag-variants";
import { parseDrillContent } from "./drill/content";
import {
  AI_ROW_ERROR,
  CELLS,
  LIST_ROWS,
  POINTROW_VARIANTS,
  pointrowProgress,
  pointrowSheetTouch,
  pointrowVars,
  ROLES,
} from "./pointrow-variants";
import {
  CONVERTER,
  DIRECT_METERS,
  HOLD_S,
  hostCount,
  LINE_METERS,
  readFeedback,
  SERIAL_VARIANTS,
  serialProgress,
  serialSheetStage,
  serialSheetTouch,
  serialVars,
} from "./serial-variants";
import { fill } from "./wordorder-content";
import "./index";

/** Units 3-1 (pointrow) and 3-4 (serial). */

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

const wrongStatement = (id: string) => {
  const c = parseDrillContent(read(id).sections).check;
  return c.statements.find((s) => s.correct)?.text ?? "";
};

describe.each([
  { id: "3-1", sim: "pointrow", variants: POINTROW_VARIANTS, vars: (v: unknown) => pointrowVars(v as never) },
  { id: "3-4", sim: "serial", variants: SERIAL_VARIANTS, vars: (v: unknown) => serialVars(v as never) },
])("$id common", ({ id, sim, variants, vars }) => {
  const unit = read(id);
  const c = parseDrillContent(unit.sections);

  it("is a required basic theme-3 unit with its view, glossary term and one holdout", () => {
    expect(unit.theme).toBe(3);
    expect(unit.level).toBe("basic");
    expect(getUnitView(sim)).toBeDefined();
    expect(findTerm(unit.term_id)).toBeDefined();
    expect(unit.variants?.map((v) => v.id)).toEqual(variants.map((v) => v.id));
    expect(variants.filter((v) => v.holdout)).toHaveLength(1);
  });

  it("has a 予想 answer that differs between learning versions and is not in the title or goal", () => {
    const learn = variants.filter((v) => !v.holdout);
    const answers = learn.map((v) => fill(c.predict.options.find((o) => o.correct)?.text ?? "", vars(v)));
    expect(new Set(answers).size).toBe(learn.length);
    for (const v of variants) {
      const shown = c.predict.options.map((o) => fill(o.text, vars(v)));
      expect(new Set(shown).size).toBe(shown.length);
      const right = fill(c.predict.options.find((o) => o.correct)?.text ?? "", vars(v));
      expect(unit.title).not.toContain(right);
      expect(unit.goal ?? "").not.toContain(right);
      expect([...fill(c.predict.question, vars(v))].length).toBeLessThanOrEqual(40);
    }
  });

  it("writes the wrong statement without absolute words, and 「ので、」 not on it alone", () => {
    const wrong = wrongStatement(id);
    for (const w of ABSOLUTE) expect(wrong).not.toContain(w);
    const others = c.check.statements.filter((s) => !s.correct);
    if (wrong.includes("ので、")) expect(others.some((s) => s.text.includes("ので、"))).toBe(true);
  });

  it("never calls a notice 返事 and never says ユニット or 旅", () => {
    const all = Object.values(unit.sections).join("\n");
    expect(all).not.toMatch(/Trap の返事|通知の返事|ユニット(?!ID)|旅/);
  });

  it("names the 用語's word before the 用語 step, and not in its question", () => {
    expect(c.term.question).not.toContain(c.term.word);
    const before = [unit.sections.問い, unit.sections.触る, unit.sections.確認].join("\n");
    const screen = id === "3-1" ? before : `${before}${pointrowSheetTouch()}${serialSheetTouch()}`;
    expect(screen).toContain(c.term.word);
  });
});

describe("3-1 pointrow", () => {
  it("uses the product's points.csv column names only", () => {
    for (const r of LIST_ROWS) for (const k of Object.keys(r.csv)) expect(POINTS_CSV_COLUMNS).toContain(k);
    for (const cell of CELLS) expect(POINTS_CSV_COLUMNS).toContain(cell.column);
    const text = Object.values(read("3-1").sections).join("\n");
    const named = text.match(/\b[a-z]+(?:_[a-z0-9]+)+\b/g) ?? [];
    expect(named.length).toBeGreaterThan(3);
    for (const col of named)
      if (!["json_v1", "input_register"].includes(col)) expect(POINTS_CSV_COLUMNS).toContain(col);
  });

  it("has more cards than picks, each pick at least twice, and the last card's pick not left alone", () => {
    expect(CELLS.length).toBeGreaterThan(ROLES.length);
    for (const r of ROLES) expect(CELLS.filter((c) => c.role === r).length).toBeGreaterThanOrEqual(2);
    const last = CELLS.at(-1);
    expect(CELLS.slice(0, -1).some((c) => c.role === last?.role)).toBe(true);
  });

  it("answers the 予想 from the engine: 点名称 (first version) is not sent, 単位 is", () => {
    expect(pointrowVars(POINTROW_VARIANTS[0] as never).right).toBe("入らない");
    expect(pointrowVars(POINTROW_VARIANTS[1] as never).right).toBe("入る");
    expect(jsonV1Key("point_name", "bacnet")).toBeNull();
  });

  it("states the product's error for the AI's row", () => {
    expect(AI_ROW_ERROR).toBe("modbus point requires address");
    expect(read("3-1").sections.確認).toContain(AI_ROW_ERROR);
  });

  it("keeps AHU-1's BACnet assignment of 1-7 (device 1201, 還気温度 = analog-input 3)", () => {
    const ra = LIST_ROWS.find((r) => r.key === "ra");
    const v17 = ADDRESS_VARIANT_INPUTS.find((v) => v.pointId === "AHU-1.RA-T" && v.bacnet.device === 1201);
    expect(ra?.csv.device_id).toBe(v17?.bacnet.device);
    expect(ra?.csv.object_instance).toBe(v17?.bacnet.instance);
    expect(ra?.cells.種別).toBe(v17?.bacnet.type);
  });

  it("finishes after every card is sorted, ignoring wrong picks and stray actions", () => {
    const acts: Record<string, unknown>[] = [
      { action: "sort", cell: "ra-name", pick: "device" },
      { action: "x" },
    ];
    for (const c of CELLS) acts.push({ action: "sort", cell: c.key, pick: c.role });
    const p = pointrowProgress(acts);
    expect(p.done).toBe(true);
    expect(p.sorted).toEqual(CELLS.map((c) => c.key));
  });
});

describe("3-4 serial", () => {
  it("counts destinations with the engine: 1, 3 and 2 by version", () => {
    expect(SERIAL_VARIANTS.map(hostCount)).toEqual([1, 3, 2]);
  });

  it("keeps 5-5's devices with 5-5's assignments", () => {
    for (const m of LINE_METERS) {
      const s = DIAG_SCENES.find((x) => x.device === m.name);
      if (!s) continue;
      expect(s.host).toBe(CONVERTER.host);
      expect(s.unitId).toBe(m.unitId);
      expect(s.behind?.converter).toBe(CONVERTER.name);
    }
    for (const m of DIRECT_METERS) {
      const s = DIAG_SCENES.find((x) => x.device === m.name);
      const host = s?.host ?? (m.name === PREDICT_DEVICE.device ? PREDICT_DEVICE.host : undefined);
      expect(host).toBe(m.host);
    }
  });

  it("does all four tasks: two meters, an absent unit, and a round with PM-22 off", () => {
    const p = serialProgress([
      { action: "read" },
      { action: "unit", to: 3 },
      { action: "read" },
      { action: "unit", to: 4 },
      { action: "read" },
      { action: "power", off: true },
      { action: "round" },
    ]);
    expect(p.tasks).toEqual({ pm21: true, pm23: true, absent: true, round: true });
    expect(p.done).toBe(true);
    expect(serialProgress([{ action: "round" }]).tasks.round).toBe(false);
    expect(serialProgress([{ action: "unit", to: 99 }]).unit).toBe(1);
  });

  it("states the wait from the product's defaults, backoff included", () => {
    expect(HOLD_S).toBe(18);
    expect(serialSheetTouch()).toContain("少なくとも 18 秒");
    expect(serialSheetTouch()).toContain("1 秒・2 秒");
    // Names and texts are separated in the sheet's round rows.
    expect(serialSheetTouch()).toContain("PM-23：");
  });

  it("keeps IP addresses and station numbers out of the 予想 figure", () => {
    for (const v of SERIAL_VARIANTS) {
      const fig = serialSheetStage(v as never, "predict");
      expect(fig).not.toMatch(/192\.0\.2|局番/);
    }
  });

  it("ties the station number to the unit identifier in the feedback, not next to the term", () => {
    const p = serialProgress([{ action: "read" }]);
    expect(p.last && readFeedback(p.last)).toContain("ユニットID 1 の要求に、局番 1 の PM-21 が答えました");
  });
});
