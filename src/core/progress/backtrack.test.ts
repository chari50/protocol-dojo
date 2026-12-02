import { describe, expect, it } from "vitest";
import { checkChoiceIndex, courseOrder, stepItems, unitRank } from "../../content/concepts";
import { units } from "../../content/load";
import { type LearnerEvent, readLegacy, SCHEMA_V } from "../log";
import { stampContentVer } from "../log/legacy";
import { backtrackOffer, backtrackTarget, laterUnit, MAX_OFFERED, returnTarget } from "./backtrack";
import { wordStates } from "./concepts";

let n = 0;
const ev = (
  type: LearnerEvent["type"],
  unit_id: string | null,
  payload: Record<string, unknown> = {},
  content_ver: number | null = 3,
): LearnerEvent => ({
  schema_v: SCHEMA_V,
  event_id: `e-${++n}`,
  device_id: "d",
  seq: n,
  unit_id,
  item_id: null,
  variant_id: null,
  content_ver,
  type,
  payload,
  device_ts: new Date(Date.UTC(2026, 10, 30, 3, 0, n)).toISOString(),
  tz: "Asia/Tokyo",
});

const unit = (id: string) => {
  const u = units.find((x) => x.id === id);
  if (!u) throw new Error(`${id} is needed`);
  return u;
};

describe("backtrackTarget (curriculum 0-3 段階2)", () => {
  it("1-9: the device instance goes back to 1-7, the broadcast to 1-5", () => {
    expect(backtrackTarget("ADDR-BACDEV", "1-9", units)).toBe("1-7");
    expect(backtrackTarget("NET-BCAST", "1-9", units)).toBe("1-5");
  });

  it("3-3: the four tables go back to 3-2", () => {
    expect(backtrackTarget("ADDR-MBTABLE", "3-3", units)).toBe("3-2");
  });

  it("falls back to an earlier unit that only introduces the concept", () => {
    // NUM-SCALE and NUM-FLOAT are introduced (not taught) by 1-4
    expect(backtrackTarget("NUM-FLOAT", "4-4", units)).toBe("1-4");
  });

  it("never returns the unit itself", () => {
    // 1-9 teaches SAFE-PERMIT and is the only unit that has it
    expect(backtrackTarget("SAFE-PERMIT", "1-9", units)).toBeNull();
    expect(backtrackTarget("ADDR-BACDEV", "1-7", units)).toBeNull();
  });

  it("never returns a unit later in course order: only the 前提カード, with 「あとで」", () => {
    expect(backtrackTarget("ADDR-BACDEV", "1-5", units)).toBeNull();
    expect(laterUnit("ADDR-BACDEV", "1-5", units)).toBe("1-7");
    expect(backtrackTarget("ADDR-MBTABLE", "1-9", units)).toBeNull();
    expect(laterUnit("ADDR-MBTABLE", "1-9", units)).toBe("3-2");
  });

  it("prefers an earlier teaching unit over an earlier introducing one, and skips hidden units", () => {
    const list = [
      { id: "1-2", hidden: false, introduces: ["X-A"] },
      { id: "1-3", hidden: true, teaches: ["X-A"] },
      { id: "2-1", hidden: false, teaches: ["X-A"] },
      { id: "3-1", hidden: false },
    ];
    expect(backtrackTarget("X-A", "3-1", list)).toBe("2-1");
    expect(backtrackTarget("X-A", "2-1", list)).toBe("1-2");
    expect(backtrackTarget("X-A", "1-2", list)).toBeNull();
    expect(laterUnit("X-A", "1-2", list)).toBe("2-1");
    expect(laterUnit("X-A", "3-1", list)).toBeNull();
  });

  it("every wrong 確認 choice of every unit goes back only to an earlier unit that has the concept", () => {
    let checked = 0;
    for (const u of courseOrder(units)) {
      const items = stepItems(u.sections.確認);
      for (const cc of u.choice_concepts ?? []) {
        if (cc.step !== "check") continue;
        expect(cc.choice).toBeLessThan(items.length);
        for (const c of cc.concepts) {
          const to = backtrackTarget(c, u.id, units);
          if (to === null) continue;
          checked++;
          expect(to, `${u.id} ${c}`).not.toBe(u.id);
          expect(unitRank(to), `${u.id} ${c} → ${to}`).toBeLessThan(unitRank(u.id));
          const t = unit(to);
          expect([...(t.teaches ?? []), ...(t.introduces ?? [])], `${u.id} ${c} → ${to}`).toContain(c);
        }
      }
    }
    expect(checked).toBeGreaterThan(10);
  });
});

describe("backtrackOffer", () => {
  it("offers the chosen item's choice_concepts as they are (file index), with the earlier unit", () => {
    // 1-9 確認, item 3 (in the file) is about the device instance
    expect(backtrackOffer(unit("1-9"), 3, units)).toEqual([
      { concept_id: "ADDR-BACDEV", to_unit: "1-7", later: null },
    ]);
    // item 0 is about the permit, which 1-9 itself teaches: not offered (L-315). It stays in
    // choice_concepts, so the wrong pick still marks it 「見直すとよい」.
    expect(
      unit("1-9").choice_concepts?.find((c) => c.step === "check" && c.choice === 0)?.concepts,
    ).toContain("SAFE-PERMIT");
    expect(backtrackOffer(unit("1-9"), 0, units)).toEqual([]);
    expect(
      wordStates(
        [
          ev(
            "check_answer",
            "1-9",
            { answer: "statement-0", correct: false, choice_index: 0 },
            unit("1-9").content_ver,
          ),
        ],
        units,
      ).get("SAFE-PERMIT"),
    ).toBe("review");
    // item 2 is the answer: no choice_concepts, nothing offered
    expect(backtrackOffer(unit("1-9"), 2, units)).toEqual([]);
    expect(backtrackOffer(unit("3-3"), 0, units)).toEqual([
      { concept_id: "ADDR-MBTABLE", to_unit: "3-2", later: null },
    ]);
  });

  it("reads the check_answer's index the way the log stores it (statement-<n> or choice_index)", () => {
    const u = unit("1-9");
    expect(checkChoiceIndex(u, { answer: "statement-3" })).toBe(3);
    expect(checkChoiceIndex(u, { answer: "statement-0", choice_index: 3 })).toBe(3);
  });

  it("never offers a concept the unit teaches or introduces: its card would name the 用語 answer early (L-315)", () => {
    for (const u of units) {
      const own = new Set([...(u.teaches ?? []), ...(u.introduces ?? [])]);
      stepItems(u.sections.確認).forEach((_, i) => {
        for (const r of backtrackOffer(u, i, units))
          expect(own.has(r.concept_id), `${u.id} ${i}`).toBe(false);
      });
    }
    // 1-1 item 2 points at SYS-GW (ゲートウェイ, the 用語 answer), which 1-1 teaches
    expect(backtrackOffer(unit("1-1"), 2, units).map((r) => r.concept_id)).not.toContain("SYS-GW");
  });

  it(`offers at most ${MAX_OFFERED} words`, () => {
    const u = {
      id: "3-1",
      choice_concepts: [
        { step: "check" as const, choice: 1, concepts: ["ADDR-BACDEV", "NET-BCAST", "NUM-REG"] },
      ],
    };
    expect(backtrackOffer(u, 1, units).map((r) => [r.concept_id, r.to_unit])).toEqual([
      ["ADDR-BACDEV", "1-7"],
      ["NET-BCAST", "1-5"],
    ]);
  });
});

describe("returnTarget (the 「1-9 の確認に戻る」 band)", () => {
  const wrongIn19 = () => [
    ev("unit_started", "1-9"),
    ev("step_entered", "1-9", { step: 3 }),
    ev("check_answer", "1-9", { answer: "statement-3", correct: false, choice_index: 3 }),
    ev("backtrack_offered", "1-9", { from_step: "check", concepts: ["ADDR-BACDEV"], to_unit: "1-7" }),
  ];
  const tookUnit = () =>
    ev("backtrack_taken", "1-9", {
      from_step: "check",
      concept_id: "ADDR-BACDEV",
      to: "unit",
      to_unit: "1-7",
    });

  it("is empty until a unit link was followed", () => {
    expect(returnTarget([])).toBeNull();
    expect(returnTarget(wrongIn19())).toBeNull();
    const primer = ev("backtrack_taken", "1-9", {
      from_step: "check",
      concept_id: "ADDR-BACDEV",
      to: "primer",
    });
    expect(returnTarget([...wrongIn19(), primer])).toBeNull();
  });

  it("points at the original unit's step while the back-target unit is open", () => {
    const log = [
      ...wrongIn19(),
      tookUnit(),
      ev("unit_started", "1-7"),
      ev("step_entered", "1-7", { step: 2 }),
    ];
    expect(returnTarget(log)).toEqual({ unit_id: "1-9", step: 3, back_unit: "1-7" });
    // a later look at a 前提カード does not replace it
    log.push(ev("backtrack_taken", "1-7", { from_step: "check", concept_id: "NUM-REG", to: "primer" }));
    expect(returnTarget(log)?.back_unit).toBe("1-7");
  });

  it("is gone once the back-target unit is completed (the return happens) or the original is", () => {
    const base = [...wrongIn19(), tookUnit(), ev("unit_started", "1-7")];
    expect(returnTarget([...base, ev("unit_completed", "1-7")])).toBeNull();
    expect(returnTarget([...base, ev("unit_completed", "1-9")])).toBeNull();
    // a 1-7 completed BEFORE the link was followed does not count
    expect(returnTarget([ev("unit_completed", "1-7"), ...base])).toEqual({
      unit_id: "1-9",
      step: 3,
      back_unit: "1-7",
    });
  });

  it("follows the latest unit link", () => {
    const log = [
      ...wrongIn19(),
      tookUnit(),
      ev("unit_started", "1-7"),
      ev("backtrack_taken", "1-7", { from_step: "check", concept_id: "NUM-REG", to: "unit", to_unit: "1-4" }),
    ];
    expect(returnTarget(log)).toEqual({ unit_id: "1-7", step: 3, back_unit: "1-4" });
  });

  it("ignores broken payloads", () => {
    expect(returnTarget([ev("backtrack_taken", "1-9", { to: "unit" })])).toBeNull();
    expect(returnTarget([ev("backtrack_taken", "1-9", { to: "unit", to_unit: 7 })])).toBeNull();
    expect(returnTarget([ev("backtrack_taken", null, { to: "unit", to_unit: "1-7" })])).toBeNull();
    expect(
      returnTarget([ev("backtrack_taken", "1-9", { to: "unit", to_unit: "1-7", from_step: "x" })]),
    ).toEqual({ unit_id: "1-9", step: 3, back_unit: "1-7" });
  });

  it("reads events stored with the older numbering (content_ver 2) in today's numbering", () => {
    // content_ver 2: 1-7 was today's 1-9, 1-5 was today's 1-7
    const old = [
      ev("unit_started", "1-7", {}, 2),
      ev(
        "backtrack_taken",
        "1-7",
        { from_step: "check", concept_id: "ADDR-BACDEV", to: "unit", to_unit: "1-5" },
        2,
      ),
      ev("unit_started", "1-5", { via: "backtrack", return_to: { unit_id: "1-7", step: 3 } }, 2),
    ].map(readLegacy);
    expect(returnTarget(old)).toEqual({ unit_id: "1-9", step: 3, back_unit: "1-7" });
    expect(old[2]?.unit_id).toBe("1-7");
    expect(old[2]?.payload.return_to).toEqual({ unit_id: "1-9", step: 3 });
    expect(returnTarget([...old, readLegacy(ev("unit_completed", "1-5", {}, 2))])).toBeNull();
  });

  it("stamps today's content_ver on a new event that names a theme-1 unit only in to_unit / return_to", () => {
    // 2-1 has no content_ver; its link to 1-6 must not be read later as the content_ver 2 1-6 (today's 1-8)
    const taken = {
      type: "backtrack_taken" as const,
      unit_id: "2-1",
      payload: { to: "unit", to_unit: "1-6" },
    };
    expect(stampContentVer(taken)).toBe(3);
    const started = {
      type: "unit_started" as const,
      unit_id: "2-1",
      payload: { return_to: { unit_id: "1-6", step: 3 } },
    };
    expect(stampContentVer(started)).toBe(3);
    expect(
      stampContentVer({ type: "backtrack_taken", unit_id: "2-1", payload: { to: "primer" } }),
    ).toBeNull();
  });
});

describe("段階2 records only", () => {
  it("offering or following a 「戻る」 never changes a word's state", () => {
    const missed = [
      ev("unit_started", "1-9"),
      ev("check_answer", "1-9", { answer: "statement-3", correct: false, choice_index: 3 }),
    ];
    const before = wordStates(missed, units);
    const after = wordStates(
      [
        ...missed,
        ev("backtrack_offered", "1-9", { from_step: "check", concepts: ["ADDR-BACDEV"], to_unit: "1-7" }),
        ev("backtrack_taken", "1-9", { from_step: "check", concept_id: "ADDR-BACDEV", to: "primer" }),
        ev("backtrack_taken", "1-9", {
          from_step: "check",
          concept_id: "ADDR-BACDEV",
          to: "unit",
          to_unit: "1-7",
        }),
      ],
      units,
    );
    expect(after).toEqual(before);
  });
});
