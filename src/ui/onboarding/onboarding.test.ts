import { describe, expect, it } from "vitest";
import { findUnit, firstCourseUnit, units } from "../../content/load";
import { type LearnerEvent, SCHEMA_V } from "../../core/log";
import { nextStep } from "../../core/progress/next-step";
import { isIphoneSafari, shouldShowAddToHome } from "./add-to-home";
import { CUES, cuePayload, latestCue, MAX_CUE_CHARS, shouldOfferCue } from "./cue";
import { introContent } from "./intro-content";
import { isFirstVisit } from "./StartScreen";

let n = 0;
const ev = (
  type: LearnerEvent["type"],
  unit_id: string | null = null,
  payload: Record<string, unknown> = {},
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
  device_ts: new Date(Date.UTC(2026, 10, 30, 0, 0, n)).toISOString(),
  tz: "Asia/Tokyo",
});

const UA = {
  iphoneSafari:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  iphoneChrome:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1",
  iphoneFirefox:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/141.0 Mobile/15E148 Safari/605.1.15",
  iphoneEdge:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/138.0.3351.95 Mobile/15E148 Safari/605.1.15",
  iphoneLine:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/15.10.0",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  android:
    "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36",
};

describe("add to home screen guidance", () => {
  it("is for Safari on an iPhone only", () => {
    expect(isIphoneSafari(UA.iphoneSafari)).toBe(true);
    for (const ua of [UA.iphoneChrome, UA.iphoneFirefox, UA.iphoneEdge, UA.iphoneLine, UA.ipad, UA.android])
      expect(isIphoneSafari(ua)).toBe(false);
  });

  it("is not shown when already opened from the home screen", () => {
    expect(shouldShowAddToHome({ userAgent: UA.iphoneSafari })).toBe(true);
    expect(shouldShowAddToHome({ userAgent: UA.iphoneSafari, standalone: true })).toBe(false);
    expect(shouldShowAddToHome({ userAgent: UA.iphoneSafari, displayModeStandalone: true })).toBe(false);
    expect(shouldShowAddToHome({ userAgent: UA.iphoneSafari, standalone: "yes" })).toBe(true);
    expect(shouldShowAddToHome({ userAgent: UA.android })).toBe(false);
  });
});

describe("cue (きっかけ)", () => {
  it("is offered once, after the given first unit is completed", () => {
    const first = "1-7";
    expect(shouldOfferCue([], first)).toBe(false);
    expect(shouldOfferCue([ev("unit_completed", "u0")], first)).toBe(false);
    const done = [ev("unit_started", first), ev("unit_completed", first)];
    expect(shouldOfferCue(done, first)).toBe(true);
    expect(
      shouldOfferCue([...done, ev("trigger_set", null, { cue: "lunch", label: "昼休みに" })], first),
    ).toBe(false);
    expect(shouldOfferCue([...done, ev("trigger_skipped")], first)).toBe(false);
    // completing it again later does not bring it back
    expect(shouldOfferCue([...done, ev("trigger_skipped"), ev("unit_completed", first)], first)).toBe(false);
    // another unit does not count, and there is nothing to offer without a first unit
    expect(shouldOfferCue([ev("unit_completed", "1-8")], first)).toBe(false);
    expect(shouldOfferCue(done, undefined)).toBe(false);
  });

  it("follows the first required unit in course order, not a fixed id", () => {
    expect(firstCourseUnit(units)?.id).toBe(units.find((u) => u.required && !u.hidden)?.id);
    // Until 1-1..1-6 exist, the course starts at 1-7 (4-4 comes after theme 2).
    expect(firstCourseUnit(units)?.id).toBe(units.some((u) => u.id === "1-1") ? "1-1" : "1-7");
    const shaped = [
      { id: "u0", required: false, hidden: true },
      { id: "1-1", required: true, hidden: false },
      { id: "1-7", required: true, hidden: false },
    ];
    expect(firstCourseUnit(shaped)?.id).toBe("1-1");
    expect(firstCourseUnit(shaped.slice(2))?.id).toBe("1-7");
    expect(firstCourseUnit([shaped[0] as (typeof shaped)[number]])).toBeUndefined();
  });

  it("stores the preset label, or the typed text cut to the limit", () => {
    expect(cuePayload("commute")).toEqual({ cue: "commute", label: "通勤電車で" });
    expect(cuePayload("custom", "  朝の点検のあと ")).toEqual({ cue: "custom", label: "朝の点検のあと" });
    expect(cuePayload("custom", "   ")).toBeNull();
    expect([...(cuePayload("custom", "あ".repeat(60))?.label ?? "")].length).toBe(MAX_CUE_CHARS);
    expect(CUES.map((c) => c.label)).toEqual(["通勤電車で", "昼休みに", "コーヒーを淹れたら", "寝る前"]);
  });

  it("latestCue keeps the last choice and reads payloads defensively", () => {
    expect(latestCue([])).toBeNull();
    const log = [
      ev("trigger_set", null, { cue: "commute", label: "通勤電車で" }),
      ev("trigger_set", null, { cue: "custom", label: "朝の点検のあと" }),
    ];
    expect(latestCue(log)).toEqual({ id: "custom", label: "朝の点検のあと" });
    expect(latestCue([...log, ev("trigger_set", null, { cue: "bedtime", label: 3 })])).toEqual({
      id: "bedtime",
      label: "寝る前",
    });
    // free text in `cue` (older events), and junk that is ignored
    expect(latestCue([ev("trigger_set", null, { cue: "朝のコーヒーのあと" })])).toEqual({
      id: "custom",
      label: "朝のコーヒーのあと",
    });
    expect(
      latestCue([
        ev("trigger_set", null, { cue: "lunch", label: "昼休みに" }),
        ev("trigger_set", null, { cue: { x: 1 }, label: ["a"] }),
        ev("trigger_set", null, { cue: "custom", label: "  " }),
      ]),
    ).toEqual({ id: "lunch", label: "昼休みに" });
  });
});

describe("U0", () => {
  it("content comes from content/units/u0.md", () => {
    const u0 = findUnit("u0");
    expect(u0?.hidden).toBe(true);
    const c = introContent(u0 as NonNullable<typeof u0>);
    expect(c.terms.map((t) => t.word)).toEqual(["空調機", "還気"]);
    expect(c.terms[0]?.meaning).toBe("空気を整えて、各部屋に送る機械です。");
    expect(c.terms[1]?.meaning).toBe("部屋から空調機に戻ってくる空気です。");
    expect(c.lead).not.toBe("");
    expect(c.ahuHeading).toContain("AHU-1");
    expect(c.ahuBody.join("")).toContain("22℃前後");
    expect(c.bridge).not.toBe("");
  });

  it("is the first visit only while the log is empty or holds an unfinished U0", () => {
    expect(isFirstVisit([])).toBe(true);
    expect(isFirstVisit([ev("unit_started", "u0"), ev("step_entered", "u0", { step: 2 })])).toBe(true);
    expect(isFirstVisit([ev("unit_started", "u0"), ev("unit_completed", "u0")])).toBe(false);
    expect(isFirstVisit([ev("quick_done")])).toBe(false);
  });

  it("after U0 the home suggests the first unit, and never suggests U0 itself", () => {
    const now = new Date("2026-11-30T12:00:00+09:00");
    const first = firstCourseUnit(units)?.id;
    expect(first).toBeDefined();
    const s0 = nextStep([], units, now);
    expect(s0.kind === "next" && s0.unit.id).toBe(first);
    const s1 = nextStep([ev("unit_started", "u0"), ev("unit_completed", "u0")], units, now);
    expect(s1.kind === "next" && s1.unit.id).toBe(first);
  });
});
