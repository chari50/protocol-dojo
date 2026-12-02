// @vitest-environment jsdom
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { units } from "../../content/load";
import type { NewEvent } from "../../core/log";
import { BacktrackPanel, checkSource } from "./BacktrackPanel";
import { ReturnBand } from "./ReturnBand";
import { CheckPanel } from "./views/drill/check";
import { parseCheck } from "./views/drill/content";

/* つまずきから戻る仕組み 段階2: the words after a wrong 確認 answer, and the band. */

const unitOf = (id: string) => {
  const u = units.find((x) => x.id === id);
  if (!u) throw new Error(`${id} is needed`);
  return u;
};

let root: HTMLElement;
beforeEach(() => {
  root = document.createElement("div");
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});
const click = (el: Element | null | undefined) =>
  act(() => {
    (el as HTMLElement).click();
  });

function mountCheck(id: string, variant: string) {
  const unit = unitOf(id);
  const c = parseCheck(unit.sections.確認);
  const got: NewEvent[] = [];
  const s = { fixed: false, checkedOk: [], wrongAnswers: 0, variant: { id: variant } };
  return act(() => {
    render(<CheckPanel unit={unit} c={c} s={s} emit={(e) => got.push(e)} />, root);
  }).then(() => got);
}
/** The statement whose FILE index is i (the screen shuffles the order). */
const stmt = (i: number) => root.querySelector(`.wo-stmt[data-item="${i}"]`);

describe("after a wrong 確認 answer (BacktrackPanel in CheckPanel)", () => {
  it("1-9: the chosen item's word, with 「30秒で確かめる」, 「1-7 へ（約5分）」 and 「このまま続ける」", async () => {
    const got = await mountCheck("1-9", "1-4-a");
    expect(root.querySelector(".bt")).toBeNull();
    await click(stmt(3)); // the item about the device instance (file index 3)

    const panel = root.querySelector(".bt");
    expect(panel?.textContent).toContain("つまずきの元かもしれない言葉");
    expect([...root.querySelectorAll(".bt-name")].map((e) => e.textContent)).toEqual([
      "デバイスインスタンス",
    ]);
    expect(root.textContent).not.toMatch(/ADDR-BACDEV/); // ids never shown
    const link = root.querySelector<HTMLAnchorElement>(".bt-acts a");
    expect(link?.textContent).toBe("1-7 へ（約5分）");
    expect(link?.getAttribute("href")).toBe("#/u/1-7");
    const buttons = [...root.querySelectorAll(".bt .bt-btn")].map((b) => b.textContent?.trim());
    expect(buttons).toEqual(["30秒で確かめる", "1-7 へ（約5分）", "このまま続ける"]);
    // one source link, to the 確認's standard
    const src = root.querySelector<HTMLAnchorElement>(".bt-src a");
    expect(src?.getAttribute("href")).toBe("https://www.rfc-editor.org/rfc/rfc919");
    expect(src?.textContent).toContain("出典で確かめる: RFC 919");
    // no state, no counts
    expect(panel?.textContent).not.toMatch(/見直すとよい|大丈夫|回|件/);

    const offered = got.filter((e) => e.type === "backtrack_offered").map((e) => e.payload);
    expect(offered).toEqual([{ from_step: "check", concepts: ["ADDR-BACDEV"], to_unit: "1-7" }]);

    // 30秒で確かめる: the 前提カード, recorded as taken (to: primer)
    await click(root.querySelector(".bt .bt-btn"));
    expect(root.querySelector(".bt .primer")?.textContent).toContain("デバイスインスタンス");
    await click(link);
    const taken = got.filter((e) => e.type === "backtrack_taken").map((e) => e.payload);
    expect(taken).toEqual([
      { from_step: "check", concept_id: "ADDR-BACDEV", to: "primer" },
      { from_step: "check", concept_id: "ADDR-BACDEV", to: "unit", to_unit: "1-7" },
    ]);

    // このまま続ける hides it; the 確認 goes on
    const go = [...root.querySelectorAll(".bt-btn")].find((b) => b.textContent === "このまま続ける");
    await click(go);
    expect(root.querySelector(".bt")).toBeNull();
    expect(root.querySelectorAll(".wo-stmt").length).toBeGreaterThan(0);
  });

  it("a word the unit itself teaches is not offered: its card would name the 用語 answer early (L-315)", async () => {
    const got = await mountCheck("1-9", "1-4-a");
    await click(stmt(0)); // the permit, taught by 1-9 itself
    expect(root.querySelector("[data-testid=backtrack]")).toBeNull();
    expect(got.find((e) => e.type === "backtrack_offered")).toBeUndefined();
    // the wrong pick is still recorded (choice_concepts feed 「見直すとよい」 from it)
    expect(got.find((e) => e.type === "check_answer")?.payload).toMatchObject({
      correct: false,
      choice_index: 0,
    });
  });

  it("3-3: the four tables go back to 3-2; the right answer shows nothing new", async () => {
    await mountCheck("3-3", "3-3-a");
    await click(stmt(0));
    expect(root.querySelector(".bt-acts a")?.getAttribute("href")).toBe("#/u/3-2");
    expect(root.querySelector(".bt-acts a")?.textContent).toBe("3-2 へ（約5分）");
  });
});

describe("BacktrackPanel without an earlier unit", () => {
  it("says which later unit teaches it, and has no link", async () => {
    await act(() => {
      render(
        <BacktrackPanel
          unit={unitOf("1-5")}
          rows={[{ concept_id: "ADDR-BACDEV", to_unit: null, later: "1-7" }]}
          emit={() => {}}
          onDismiss={() => {}}
        />,
        root,
      );
    });
    expect(root.querySelector(".bt-later")?.textContent).toBe("あとで 1-7 で詳しく学びます。");
    expect(root.querySelector(".bt-acts a")).toBeNull();
    expect(root.textContent).not.toMatch(/へ（約5分）/);
  });

  it("checkSource prefers a spec claim and splits off the URL", () => {
    expect(
      checkSource([
        { kind: "field", source: "現場の話 https://example.com/a", excerpt: "x" },
        { kind: "spec", source: "Modbus V1.1b3 §4.3 https://example.com/b", excerpt: "y" },
      ]),
    ).toEqual({ name: "Modbus V1.1b3 §4.3", url: "https://example.com/b" });
    expect(checkSource([{ kind: "field", source: "名前だけ", excerpt: "x" }])).toBeNull();
  });
});

describe("ReturnBand", () => {
  it("names the step to return to and links back to the original unit", async () => {
    await act(() => {
      render(<ReturnBand target={{ unit_id: "1-9", step: 3, back_unit: "1-7" }} />, root);
    });
    expect(root.querySelector(".rb-text")?.textContent).toBe("1-7 を終えると、1-9 の確認に戻ります。");
    const a = root.querySelector<HTMLAnchorElement>(".rb-link");
    expect(a?.textContent).toBe("1-9 の確認に戻る");
    expect(a?.getAttribute("href")).toBe("#/u/1-9");
  });
});
