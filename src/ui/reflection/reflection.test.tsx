// @vitest-environment jsdom
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findUnit, units } from "../../content/load";
import { createLogStore, type KeyValueStorage, type LogStore } from "../../core/log";
import { aggregate, combineWords, encodeWords, formatReading, polling } from "../../engine";
import { LogProvider } from "../shell/log-context";
import "../unit/views"; // registers the views (and their 問い)
import { AiCheck } from "./AiCheck";
import { FORECASTS } from "./forecast";
import { unitQuestion } from "./recap";
import {
  RETAIN_HOUR,
  RETAIN_LIMIT,
  SAMPLE_POLL,
  SAMPLE_POLL_SEEN,
  SAMPLE_QUESTION,
  SAMPLE_STATEMENTS,
  sampleFor,
} from "./sample-output";
import { WelcomeBack } from "./WelcomeBack";

const DAY = 86_400_000;
const FORBIDDEN = /連続|日ぶり|日空い|日間|期限切れ|ストリーク|\d+\s*件|\d+\s*日/;

describe("次のテーマの予想", () => {
  it("has one question for each theme 2–8, with 「わからない」 last and a valid answer", () => {
    expect(FORECASTS.map((f) => f.theme)).toEqual([2, 3, 4, 5, 6, 7, 8]);
    for (const f of FORECASTS) {
      expect([...f.question].length, f.id).toBeLessThanOrEqual(40);
      expect(f.choices.at(-1)).toBe("わからない");
      expect(f.answer).toBeGreaterThanOrEqual(0);
      expect(f.answer).toBeLessThan(f.choices.length - 1);
    }
  });

  it("the polling forecast agrees with the engine: a 20 s peak can fall between 60 s reads", () => {
    const f = FORECASTS.find((x) => x.id === "f2-polling");
    expect(f?.choices[f.answer]).toBe("残らないことがある");
    expect(polling(SAMPLE_POLL).peakSeen).toBe(false);
    expect(SAMPLE_POLL.interval).toBe(60);
    expect(SAMPLE_POLL.signal.peak.length).toBe(20);
  });
});

describe("用意した長めのAIの回答", () => {
  it("shows only statements of completed units, and always has a mistake to find", () => {
    expect(sampleFor(new Set()).every((s) => s.unit === null)).toBe(true);
    for (const u of units.filter((x) => !x.hidden && x.theme >= 1)) {
      const list = sampleFor(new Set([u.id]));
      expect(
        list.some((s) => s.wrong),
        u.id,
      ).toBe(true);
    }
    for (const s of SAMPLE_STATEMENTS) if (s.wrong) expect(s.fix, s.id).toContain("==");
  });

  it("takes its numbers from the engine", () => {
    const regs = encodeWords(23.5, "ABCD");
    const wo = SAMPLE_STATEMENTS.find((s) => s.id === "s-wordorder");
    expect(wo?.why).toContain(`${formatReading(combineWords(regs, "CDAB"))}℃`);
    expect(SAMPLE_STATEMENTS.find((s) => s.id === "s-address")?.text).toContain("アドレス 100");
    expect(SAMPLE_POLL_SEEN).toBe(false);
  });

  it("writes 7-4's need in its own statement, so it is wrong from what is shown (PR #47)", () => {
    // SAMPLE_QUESTION only asks how to send the value: the need to find the days over the limit
    // must be in the statement, or dropping the maximum could not be judged wrong.
    expect(SAMPLE_QUESTION).not.toContain("超え");
    const s = SAMPLE_STATEMENTS.find((x) => x.id === "s-retain");
    expect(s?.wrong).toBe(true);
    expect(s?.text).toContain(`${RETAIN_LIMIT}℃ を超えた日`);
    expect(s?.text).toContain("数えられるよう");
    expect(s?.text).toContain("最大は捨て");
    // The example hour is over the limit at its maximum but not on its mean.
    expect(aggregate(RETAIN_HOUR, "max")).toBeGreaterThan(RETAIN_LIMIT);
    expect(aggregate(RETAIN_HOUR, "mean")).toBeLessThan(RETAIN_LIMIT);
    expect(s?.why).toContain(`平均 ${aggregate(RETAIN_HOUR, "mean").toFixed(1)}℃`);
  });
});

describe("さっきの問い", () => {
  it("every visible unit gives its 問い in one line, with the placeholders filled in", () => {
    for (const u of units.filter((x) => !x.hidden && x.theme >= 1)) {
      const q = unitQuestion(u, []);
      expect(q, u.id).toBeTruthy();
      expect(q, u.id).not.toMatch(/[{}\n]/);
    }
  });
});

function memoryStorage(): KeyValueStorage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe("screens", () => {
  let root: HTMLElement;
  let store: LogStore;
  let clock = Date.parse("2026-11-01T09:00:00+09:00");
  beforeEach(() => {
    root = document.createElement("div");
    document.body.appendChild(root);
    clock = Date.parse("2026-11-01T09:00:00+09:00");
    store = createLogStore({
      storage: memoryStorage(),
      timeZone: () => "Asia/Tokyo",
      now: () => new Date(clock),
    });
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  });
  afterEach(() => {
    render(null, root);
    root.remove();
  });
  const button = (re: RegExp) => {
    const b = [...root.querySelectorAll("button")].find((x) => re.test(x.textContent ?? ""));
    if (!b) throw new Error(`no button ${re}`);
    return b;
  };
  const mount = (node: preact.ComponentChild) =>
    act(() => {
      render(<LogProvider store={store}>{node}</LogProvider>, root);
    });

  it("おかえり: no day count, a warm-up that counts for nothing, the きっかけ and 続き", () => {
    store.append({ type: "unit_started", unit_id: "4-4" });
    store.append({ type: "check_answer", unit_id: "4-4", payload: { correct: true } });
    store.append({ type: "unit_completed", unit_id: "4-4" });
    store.append({ type: "trigger_set", payload: { cue: "commute", label: "通勤電車で" } });
    store.append({ type: "unit_started", unit_id: "1-7" });
    store.append({ type: "step_entered", unit_id: "1-7", payload: { step: 2 } });
    clock += 9 * DAY;
    vi.useFakeTimers({ now: clock, toFake: ["Date"] });
    try {
      const onClose = vi.fn();
      mount(<WelcomeBack units={units} find={findUnit} onClose={onClose} />);
      const text = root.textContent ?? "";
      expect(text).toContain("おかえりなさい");
      expect(text).toContain("通勤電車で");
      expect(text).toContain("さっきの問い");
      expect(text).toContain("続き：1-7");
      expect(text).not.toMatch(FORBIDDEN);
      expect(text).not.toMatch(/\{\w+\}/);

      // the warm-up: answer it, and it is a warmup_answer
      const choice = root.querySelector<HTMLButtonElement>(".rv-choice");
      act(() => choice?.click());
      act(() => button(/たぶんで決定/).click());
      const last = store.all().at(-1);
      expect(last?.type).toBe("warmup_answer");
      expect(store.all().some((e) => e.type === "review_answer")).toBe(false);
      expect(root.textContent).not.toContain("明日もう一度出します");

      // choose the きっかけ again on the same screen
      act(() => button(/選び直す/).click());
      act(() => button(/寝る前/).click());
      expect(store.all().at(-1)?.payload).toMatchObject({ cue: "bedtime" });
      expect(root.textContent).toContain("次に開くきっかけを「寝る前」にしました。");
    } finally {
      vi.useRealTimers();
    }
  });

  it("AIの回答の点検: the pasted text is never written to the log, and is cleared", () => {
    store.append({ type: "unit_started", unit_id: "4-4" });
    store.append({
      type: "term_added",
      unit_id: "4-4",
      payload: { term_id: "T4-WORDORDER-01", mode: "chip" },
    });
    store.append({ type: "unit_completed", unit_id: "4-4" });
    const done = vi.fn();
    mount(<AiCheck onDone={done} />);
    act(() => button(/自分のAIの回答を点検する/).click());
    const ta = root.querySelector<HTMLTextAreaElement>("textarea");
    const SECRET = "社外秘のAI回答 ZX-81-SECRET";
    act(() => {
      if (!ta) return;
      ta.value = SECRET;
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => root.querySelector<HTMLInputElement>(".rf-check input")?.click());
    act(() => button(/点検を終える/).click());
    const last = store.all().at(-1);
    expect(last).toMatchObject({ type: "ai_check", payload: { source: "own", ids: ["T4-WORDORDER-01"] } });
    expect(JSON.stringify(store.all())).not.toContain("ZX-81-SECRET");
    expect(root.querySelector("textarea")).toBeNull();
    expect(root.textContent).not.toContain("ZX-81-SECRET");
    act(() => button(/次へ/).click());
    expect(done).toHaveBeenCalledWith("own");
  });

  it("practice on the prepared answer: tap the wrong ones, then see why", () => {
    store.append({ type: "unit_started", unit_id: "4-4" });
    store.append({ type: "unit_completed", unit_id: "4-4" });
    mount(<AiCheck onDone={() => {}} />);
    act(() => button(/用意した回答で練習する/).click());
    act(() => button(/CDAB の順につなぐと/).click());
    act(() => button(/点検を終える/).click());
    expect(store.all().at(-1)?.payload).toEqual({ source: "sample", ids: ["s-wordorder"] });
    expect(root.textContent).toContain("見抜きました。");
    expect(root.textContent).toContain("正しい指示");
  });
});
