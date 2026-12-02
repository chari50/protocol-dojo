// @vitest-environment jsdom
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findUnit, units } from "../../content/load";
import { createLogStore, type KeyValueStorage, type LogStore } from "../../core/log";
import type { ReviewItem } from "../../core/progress/review";
import { LogProvider } from "../shell/log-context";
import { getUnitView } from "../unit/registry";
import { VARIANT_INPUTS } from "../unit/views/wordorder-variants";
import "../unit/views"; // registers the word-order review question
import { reviewQuestion } from "./questions";
import { ReviewCard } from "./ReviewCard";

const item = (extra: Partial<ReviewItem> = {}): ReviewItem => ({
  unit_id: "4-4",
  item_unit: "4-4",
  q: "1-1-q1",
  variant_id: "1-1-h",
  axis: "wordorder",
  protocol: "modbus",
  holdout: true,
  due: true,
  attempt: 0,
  ...extra,
});

describe("review questions from content", () => {
  it("4-4 declares the same versions in frontmatter as the view computes", () => {
    const u = findUnit("4-4");
    expect(u?.variants?.map((v) => v.id)).toEqual(VARIANT_INPUTS.map((v) => v.id));
    expect(u?.variants?.filter((v) => v.holdout).map((v) => v.id)).toEqual(
      VARIANT_INPUTS.filter((v) => v.holdout).map((v) => v.id),
    );
    expect(u?.review_q.length).toBeGreaterThan(0);
  });

  it("every visible unit's review_q can be shown with every version, holdouts included", () => {
    // Hidden units (u0, sample) are never scheduled for review (src/core/progress/review.ts).
    for (const u of units.filter((x) => !x.hidden)) {
      const variants = u.variants?.length ? u.variants : [null];
      for (const q of u.review_q)
        for (const v of variants) {
          const at = `${u.id} ${q} ${v?.id ?? "-"}`;
          const shown = reviewQuestion(
            item({
              unit_id: u.id,
              item_unit: u.id,
              q,
              variant_id: v?.id ?? null,
              holdout: Boolean(v?.holdout),
            }),
            findUnit,
          );
          expect(shown, at).not.toBeNull();
          expect(shown?.question.prompt, at).toBeTruthy();
          expect(
            shown?.question.choices.filter((c) => c.correct),
            at,
          ).toHaveLength(1);
        }
    }
  });

  // checkQuestion copies only the 確認 text and choices. A unit whose 確認 needs a line that is
  // only in the figure above it (the Stage) registers a review question that gives the figure
  // back as facts (L-406). Every other unit on main states the figure's premises in the question.
  // Add a unit here when its 確認 relies on its figure.
  const FIGURE_DEPENDENT = ["5-8", "6-7", "7-7", "8-6", "8-7"];

  it("units whose 確認 needs the figure show the figure's lines as facts in review", () => {
    let checked = 0;
    for (const id of FIGURE_DEPENDENT) {
      const u = findUnit(id);
      expect(u, `${id} is on main`).toBeDefined();
      if (!u) continue;
      expect(u.review_q.length, `${id} has review_q`).toBeGreaterThan(0);
      expect(u.variants?.length, `${id} has versions`).toBeGreaterThan(0);
      const figure = (getUnitView(u.sim)?.sheetStage?.(u, [], "check") ?? "")
        .split("\n")
        .filter((l) => l.startsWith("- "))
        .map((l) => l.slice(2));
      expect(figure.length, `${id} has a 確認 figure`).toBeGreaterThan(0);
      const variants = u.variants?.length ? u.variants : [null];
      for (const q of u.review_q)
        for (const v of variants) {
          const at = `${id} ${q} ${v?.id ?? "-"}`;
          const shown = reviewQuestion(
            item({ unit_id: id, item_unit: id, q, variant_id: v?.id ?? null, holdout: Boolean(v?.holdout) }),
            findUnit,
          )?.question;
          expect(shown?.facts?.length, at).toBeGreaterThan(0);
          for (const line of figure) expect(shown?.facts, at).toContain(line);
          checked++;
        }
    }
    const expected = FIGURE_DEPENDENT.reduce((n, id) => {
      const u = findUnit(id);
      return n + (u ? u.review_q.length * (u.variants?.length ?? 0) : 0);
    }, 0);
    expect(checked).toBe(expected);
  });

  it("1-1-q1 asks for the order on the holdout registers, with exactly one order matching", () => {
    const shown = reviewQuestion(item(), findUnit);
    const q = shown?.question;
    expect(q?.facts?.[0]).toMatch(/[0-9A-F]{2} [0-9A-F]{2} \| [0-9A-F]{2} [0-9A-F]{2}/);
    expect(q?.facts?.[1]).toContain("18.5℃");
    expect(q?.choices.map((c) => c.correct)).toEqual([false, false, true, false]); // BADC
    expect(q?.choices[2]?.text).toBe("BADC で読む → 18.6℃");
    expect(q?.hint).toBeTruthy();
  });

  it("other ids repeat the 確認 question, with the choices rotated by attempt", () => {
    const a = reviewQuestion(item({ q: "1-1-q2", attempt: 0 }), findUnit)?.question;
    const b = reviewQuestion(item({ q: "1-1-q2", attempt: 1 }), findUnit)?.question;
    expect(a?.asked).toBe("AHU-1 の還気温度（float32）を Modbus で読みたい");
    // 4-4's answer is a whole answer; whole answers stay last while the statements rotate
    expect(a?.choices.find((c) => c.correct)?.text).toBe("この情報では決められない");
    expect(a?.choices.slice(-2).map((c) => c.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(b?.choices.slice(-2).map((c) => c.text)).toEqual(["誤りはない", "この情報では決められない"]);
    expect(a?.choices.map((c) => c.text)).not.toEqual(b?.choices.map((c) => c.text));
    expect(a?.fix).toContain("==");
  });
});

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe("ReviewCard", () => {
  let root: HTMLElement;
  let store: LogStore;
  beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    store = createLogStore({ storage: memoryStorage(), timeZone: () => "Asia/Tokyo" });
  });
  afterEach(() => {
    render(null, root);
    root.remove();
  });
  const mount = (it: ReviewItem) => {
    const shown = reviewQuestion(it, findUnit);
    if (!shown) throw new Error("no question");
    act(() => {
      render(
        <LogProvider store={store}>
          <ReviewCard
            item={it}
            unit={shown.unit}
            question={shown.question}
            scheduled={findUnit(it.unit_id)}
            mode="extra"
          />
        </LogProvider>,
        root,
      );
    });
  };
  const button = (re: RegExp) => {
    const b = [...root.querySelectorAll("button")].find((x) => re.test(x.textContent ?? ""));
    if (!b) throw new Error(`no button ${re}`);
    return b;
  };

  it("records a sure wrong answer with the hint flag, and says it comes back tomorrow", () => {
    mount(item());
    act(() => button(/どのあたり/).click());
    act(() => button(/^ABCD/).click());
    act(() => button(/確信ありで決定/).click());
    const [e] = store.all();
    expect(e).toMatchObject({
      type: "review_answer",
      unit_id: "4-4",
      item_id: "1-1-q1",
      variant_id: "1-1-h",
    });
    expect(e?.payload).toMatchObject({
      correct: false,
      sure: true,
      hinted: true,
      axis: "wordorder",
      protocol: "modbus",
    });
    const text = root.textContent ?? "";
    expect(text).toContain("自信があった問いほど、直りやすいです。");
    expect(text).toContain("明日もう一度出します。");
    expect(text).not.toMatch(/期限切れ|連続|\d+件/);
  });

  it("records a correct answer to the 確認 question", () => {
    mount(item({ q: "1-1-q2" }));
    act(() => button(/この情報では決められない/).click());
    act(() => button(/たぶんで決定/).click());
    expect(root.textContent).toContain("正解です。");
    expect(store.all().at(-1)?.payload).toMatchObject({ correct: true, sure: false, hinted: false });
  });
});
