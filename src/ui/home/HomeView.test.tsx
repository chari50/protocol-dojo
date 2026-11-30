// @vitest-environment jsdom
import { render } from "preact";
import { describe, expect, it } from "vitest";
import { type LearnerEvent, SCHEMA_V } from "../../core/log";
import { type HomeUnit, HomeView } from "./HomeView";

const unit = (id: string, theme: number, extra: Partial<HomeUnit> = {}): HomeUnit => ({
  id,
  theme,
  title: `単元 ${id} の題`,
  minutes: 5,
  required: true,
  hidden: false,
  goal: `${id} の学ぶこと`,
  can_do: `${id} でできること`,
  ...extra,
});
const SAMPLE = unit("sample", 0, { hidden: true, required: false });
const UNITS = [SAMPLE, unit("1-1", 1), unit("1-2", 1)];
const NOW = new Date("2026-11-30T12:00:00+09:00");

let n = 0;
const ev = (
  type: LearnerEvent["type"],
  ts: string,
  payload: Record<string, unknown> = {},
  unit_id: string | null = null,
): LearnerEvent => ({
  schema_v: SCHEMA_V,
  event_id: `e${++n}`,
  device_id: "d",
  seq: n,
  unit_id,
  item_id: null,
  variant_id: null,
  content_ver: null,
  type,
  payload,
  device_ts: ts,
  tz: "Asia/Tokyo",
});

function mount(units: readonly HomeUnit[], events: readonly LearnerEvent[]) {
  const el = document.createElement("div");
  render(<HomeView units={units} events={events} now={NOW} />, el);
  return el;
}

const FORBIDDEN = /連続|日連続|日ぶり|日空|期限切れ|なぜ学ぶ|学ぶ理由|ストリーク/;

describe("HomeView", () => {
  it("shows the next unit's goal, can_do, totals and the open-segments summary", () => {
    const el = mount(UNITS, []);
    const text = el.textContent ?? "";
    expect(text).toContain("次の5分で身につくこと（1-1）");
    expect(text).toContain("1-1 の学ぶこと");
    expect(text).toContain("到達の目安：1-1 でできること");
    expect(text).toContain("この数字は増えるだけで、減ることはありません。");
    expect(el.querySelector(".bld .vh")?.textContent).toBe("5区間中0区間開通。いまは全体像");
    expect(el.querySelector(".primary")?.textContent).toContain("次：1-1");
    expect(el.querySelector(".primary")?.getAttribute("href")).toBe("#/u/1-1");
    expect(text).toContain("8つのテーマ");
    expect(text).toContain("残り5テーマを見る");
    expect(text).not.toMatch(FORBIDDEN);
  });

  it("says 続き only for a unit that was started and not finished", () => {
    const el = mount(UNITS, [ev("unit_started", "2026-11-30T09:00:00+09:00", {}, "1-1")]);
    expect(el.querySelector(".primary")?.textContent).toContain("続き：1-1");
  });

  it("counts totals from events", () => {
    const el = mount(UNITS, [
      ev("check_answer", "2026-11-30T09:00:00+09:00", { correct: true, fixed: true }),
      ev("term_added", "2026-11-30T09:01:00+09:00", { term_id: "T1" }),
    ]);
    const nums = [...el.querySelectorAll(".totals b")].map((b) => b.textContent);
    expect(nums).toEqual(["1", "1", "1"]);
  });

  it("does not show a day count even after a long break", () => {
    const el = mount(UNITS, [ev("quick_done", "2026-11-01T09:00:00+09:00")]);
    expect(el.textContent).not.toMatch(FORBIDDEN);
    expect(el.textContent).not.toMatch(/\d+日/);
    expect(el.querySelector(".primary")?.textContent).toContain("次：1-1");
  });

  it("shows a friendly empty state when only the hidden sample exists", () => {
    const el = mount([SAMPLE], []);
    expect(el.textContent).toContain("単元を準備しています");
    expect(el.querySelector(".primary")).toBeNull();
    expect(el.querySelector(".bld .vh")?.textContent).toContain("5区間中0区間開通");
  });
});
