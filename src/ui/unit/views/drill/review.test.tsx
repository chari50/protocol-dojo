// @vitest-environment jsdom
import { render } from "preact";
import { useState } from "preact/hooks";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findUnit } from "../../../../content/load";
import { findTerm } from "../../../../core/glossary";
import { parseDrillContent, type ReviewItem } from "./content";
import { reviewedIds, TermReview } from "./review";

/** 8-7's 用語 step: review cards that name no word until opened (L-394・L-401). */

const unit = findUnit("8-7");
const items = unit ? (parseDrillContent(unit.sections).review ?? []) : [];
const wordOf = (it: ReviewItem) => findTerm(findUnit(it.unitId)?.term_id ?? "")?.word.ja ?? "";

/** Every 2-character piece of the word (its letters only), so a part of it is caught too. */
function pieces(word: string): string[] {
  const out: string[] = [];
  for (const part of word.split(/[^\p{L}\p{N}]+/u))
    for (let i = 0; i + 2 <= part.length; i++) out.push(part.slice(i, i + 2));
  return out;
}

let root: HTMLElement;
beforeEach(() => {
  root = document.createElement("div");
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

function Harness() {
  const [actions, setActions] = useState<Record<string, unknown>[]>([]);
  return (
    <TermReview
      items={items}
      opened={reviewedIds(actions, items)}
      variantId="8-7-a"
      emit={(e) => setActions((a) => [...a, (e as { payload: Record<string, unknown> }).payload])}
    />
  );
}

describe("review cards (8-7 用語)", () => {
  it("has six cards, each word in the glossary", () => {
    expect(items).toHaveLength(6);
    for (const it of items) expect(wordOf(it), it.unitId).not.toBe("");
  });

  it("shows no word, nor any part of it, in a label or on a closed card", async () => {
    await act(() => {
      render(<Harness />, root);
    });
    for (const it of items) {
      const closed = root.querySelector(`[data-review="${it.unitId}"]`)?.textContent ?? "";
      const title = findUnit(it.unitId)?.title ?? "";
      expect(closed, it.unitId).not.toContain(title);
      for (const p of pieces(wordOf(it))) {
        expect(it.label, `${it.unitId} ${p}`).not.toContain(p);
        expect(closed, `${it.unitId} ${p}`).not.toContain(p);
      }
    }
  });

  it("opens a card with its title and word, and moves the focus to the word", async () => {
    await act(() => {
      render(<Harness />, root);
    });
    const first = items[0];
    if (!first) throw new Error("no card");
    const li = () => root.querySelector(`[data-review="${first.unitId}"]`);
    await act(() => {
      li()?.querySelector<HTMLElement>(".au-open")?.click();
    });
    await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(li()?.textContent).toContain(wordOf(first));
    expect(li()?.textContent).toContain(findUnit(first.unitId)?.title ?? "?");
    expect(document.activeElement).toBe(li()?.querySelector(".au-word"));
  });
});
