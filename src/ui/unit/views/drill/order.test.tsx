// @vitest-environment jsdom
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { units } from "../../../../content/load";
import type { NewEvent } from "../../../../core/log";
import { CheckPanel } from "./check";
import { parseCheck } from "./content";
import { statementOrder } from "./order";

describe("確認 display order", () => {
  it("is a permutation of the file order, the same every time for a unit and version", () => {
    for (const n of [2, 3, 4, 5, 6]) {
      const a = statementOrder(n, "8-1", "8-1-a");
      expect([...a].sort()).toEqual(Array.from({ length: n }, (_, i) => i));
      expect(statementOrder(n, "8-1", "8-1-a")).toEqual(a); // a reload shows the same order
    }
  });

  it("puts the wrong statement at different places across the units", () => {
    const places = new Set<number>();
    for (const u of units.filter((x) => !x.hidden)) {
      let c: ReturnType<typeof parseCheck>;
      try {
        c = parseCheck(u.sections.確認);
      } catch {
        continue; // units without a drill-style 確認
      }
      const wrong = c.statements.findIndex((s) => s.correct);
      if (wrong < 0) continue;
      const v = u.variants?.find((x) => !x.holdout)?.id ?? u.id;
      places.add(statementOrder(c.statements.length, u.id, v).indexOf(wrong));
    }
    expect(places.size).toBeGreaterThanOrEqual(3);
  });
});

describe("CheckPanel records the file index, whatever the display order", () => {
  let root: HTMLElement;
  beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
  });
  afterEach(() => {
    render(null, root);
    root.remove();
  });

  const unit = units.find((u) => u.id === "8-1");
  if (!unit) throw new Error("8-1 is needed");
  const c = parseCheck(unit.sections.確認);
  const state = { fixed: false, checkedOk: [], wrongAnswers: 0, variant: { id: "8-1-a" } };

  it("shows the statements shuffled and stores statement-<file index> and the file choice_index", async () => {
    const got: NewEvent[] = [];
    await act(() => {
      render(<CheckPanel unit={unit} c={c} s={state} emit={(e) => got.push(e)} />, root);
    });
    const buttons = [...root.querySelectorAll<HTMLButtonElement>(".wo-stmt")];
    const order = statementOrder(c.statements.length, "8-1", "8-1-a");
    expect(buttons.map((b) => Number(b.dataset.item))).toEqual(order);
    expect(buttons.map((b) => b.querySelector(".ln")?.textContent)).toEqual(
      order.map((_, k) => String(k + 1)),
    );
    for (const b of buttons) {
      const i = Number(b.dataset.item);
      expect(b.textContent).toContain(c.statements[i]?.text);
      await act(() => b.click());
    }
    const answers = got.filter((e) => e.type === "check_answer").map((e) => e.payload);
    expect(answers.map((p) => p?.answer)).toEqual(order.map((i) => `statement-${i}`));
    // choice_index counts the 確認 list in the file: statements come first there in 8-1.
    expect(answers.map((p) => p?.choice_index)).toEqual(order);
  });
});
