import { describe, expect, it } from "vitest";
import { units } from "../../content/load";
import { createLogStore, type LearnerEvent, SCHEMA_V } from "../log";
import { reviewWords, wordStates } from "./concepts";

/* Curriculum 0-3 テスト (the parts built with 段階1 and the 教える人のための機能). */

const u19 = units.find((u) => u.id === "1-9");
const u17 = units.find((u) => u.id === "1-7");
if (!u19 || !u17) throw new Error("1-7 and 1-9 are needed");

let n = 0;
function ev(
  type: LearnerEvent["type"],
  unit_id: string | null,
  payload: Record<string, unknown> = {},
  ver = 3,
) {
  n++;
  return {
    schema_v: SCHEMA_V,
    event_id: `t-${n}`,
    device_id: "t",
    seq: n,
    unit_id,
    item_id: null,
    variant_id: null,
    content_ver: unit_id ? ver : null,
    type,
    payload,
    device_ts: `2026-11-30T10:${String(n % 60).padStart(2, "0")}:00+09:00`,
    tz: "Asia/Tokyo",
  } satisfies LearnerEvent;
}

/** 1-9 確認: the 4th item (index 3, about the device instance) picked as the wrong one. */
const missBacdev = () =>
  ev("check_answer", "1-9", { answer: "statement-3", correct: false, choice_index: 3 });

describe("wordStates (見直すとよい)", () => {
  it("a wrong 確認 choice marks its choice_concepts", () => {
    expect(wordStates([missBacdev()], units).get("ADDR-BACDEV")).toBe("review");
    expect(reviewWords([missBacdev()], units)).toEqual(["ADDR-BACDEV"]);
  });

  it("leaves out the unit's own words while it is in progress: the list is not a way round the 用語 step (L-238)", () => {
    // 1-9 item 0 points at SAFE-PERMIT, which 1-9 itself teaches
    const missPermit = ev("check_answer", "1-9", { answer: "statement-0", correct: false, choice_index: 0 });
    expect(wordStates([missPermit], units).get("SAFE-PERMIT")).toBe("review");
    expect(reviewWords([missPermit], units)).not.toContain("SAFE-PERMIT");
    expect(reviewWords([missPermit, ev("unit_completed", "1-9")], units)).toContain("SAFE-PERMIT");
  });

  it("reads older events by their answer field", () => {
    const old = ev("check_answer", "1-9", { answer: "statement-3", correct: false });
    expect(wordStates([old], units).get("ADDR-BACDEV")).toBe("review");
  });

  it("ignores an answer recorded for another content_ver (choices are numbers into that version)", () => {
    const other = ev("check_answer", "1-9", { correct: false, choice_index: 3 }, u19.content_ver + 1);
    expect(wordStates([other], units).size).toBe(0);
  });

  it("tapping words and opening cards, any number of times, changes nothing", () => {
    const base = [missBacdev()];
    const taps = Array.from({ length: 5 }, () => [
      ev("term_peeked", "1-9", { concept_id: "ADDR-BACDEV", step: "predict" }),
      ev("primer_seen", "1-9", { concept_id: "ADDR-BACDEV", from_unit: "1-9", step: "predict" }),
      ev("term_peeked", "1-7", { concept_id: "NET-IP", step: "touch" }),
    ]).flat();
    expect(wordStates([...base, ...taps], units)).toEqual(wordStates(base, units));
    expect(wordStates(taps, units).size).toBe(0);
  });

  it("a 「たぶん」 right review does not make a word fine; neither does a hinted one", () => {
    const guess = ev("review_answer", "1-7", { correct: true, sure: false, item_unit: "1-7" });
    const hinted = ev("review_answer", "1-7", { correct: true, sure: true, hinted: true, item_unit: "1-7" });
    const miss = ev("check_answer", "1-7", { correct: false, choice_index: 4 });
    expect(wordStates([miss, guess, hinted], units).get("ADDR-BACDEV")).toBe("review");
    expect(wordStates([guess, hinted], units).size).toBe(0);
  });

  it("a sure, unhinted right review of the unit clears it", () => {
    const miss = ev("check_answer", "1-7", { correct: false, choice_index: 4 });
    const sure = ev("review_answer", "1-7", { correct: true, sure: true, item_unit: "1-7" });
    expect(wordStates([miss, sure], units).get("ADDR-BACDEV")).toBe("ok");
    expect(reviewWords([miss, sure], units)).toEqual([]);
  });

  it("a completed unit or a right 確認 answer is not proof", () => {
    const list = [
      missBacdev(),
      ev("check_answer", "1-9", { correct: true, fixed: true, choice_index: 2 }),
      ev("unit_completed", "1-9"),
    ];
    expect(wordStates(list, units).get("ADDR-BACDEV")).toBe("review");
  });

  it("the same events imported twice give the same words (union by event_id)", () => {
    // 1-7 is completed: its own words (ADDR-MBREG, ADDR-BACDEV) are listed (ownWordsInProgress)
    const list = [
      missBacdev(),
      ev("check_answer", "1-7", { correct: false, choice_index: 1 }),
      ev("unit_completed", "1-7"),
    ];
    const store = createLogStore({ storage: null });
    store.merge(list);
    store.merge(list);
    expect(reviewWords(store.all(), units)).toEqual(reviewWords(list, units));
    expect(reviewWords(store.all(), units).sort()).toEqual(["ADDR-BACDEV", "ADDR-MBREG"]);
  });

  it("the most recently missed word comes first", () => {
    const a = ev("check_answer", "1-7", { correct: false, choice_index: 1 });
    const b = missBacdev();
    const done17 = ev("unit_completed", "1-7");
    expect(reviewWords([a, b, done17], units)).toEqual(["ADDR-BACDEV", "ADDR-MBREG"]);
    expect(reviewWords([b, a, done17], units)).toEqual(["ADDR-MBREG", "ADDR-BACDEV"]);
  });
});
