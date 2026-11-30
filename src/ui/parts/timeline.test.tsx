// @vitest-environment jsdom
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatSeconds, Timeline } from "./timeline";

let root: HTMLElement;
let reduce = false;
beforeEach(() => {
  vi.useFakeTimers();
  root = document.createElement("div");
  document.body.appendChild(root);
  window.matchMedia = ((q: string) => ({
    matches: q.includes("reduce") ? reduce : false,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  render(null, root);
  root.remove();
  vi.useRealTimers();
  reduce = false;
});

const mount = () =>
  act(() => {
    render(
      <Timeline
        label="テスト"
        duration={60}
        frames={[10, 20, 30]}
        chart={{
          min: 20,
          max: 25,
          ticks: [21, 24],
          truth: [
            [0, 22],
            [60, 22],
          ],
          points: [10, 20, 30].map((t) => ({ t, v: 22, kind: "read" as const })),
        }}
        describe={(t) => `いま ${t}秒`}
      />,
      root,
    );
  });
const tl = () => root.querySelector(".tl") as HTMLElement;
const btn = (name: string) => root.querySelector(`button[aria-label="${name}"]`) as HTMLButtonElement | null;
const marks = () => root.querySelectorAll(".tl-read").length;

describe("Timeline", () => {
  it("plays frame by frame, and pauses", () => {
    mount();
    expect(tl().dataset.playing).toBe("true");
    expect(tl().dataset.last).toBe("4"); // 0, 10, 20, 30, 60
    expect(marks()).toBe(0);
    act(() => void vi.advanceTimersByTime(400));
    expect(tl().dataset.frame).toBe("1");
    expect(marks()).toBe(1);
    act(() => btn("一時停止")?.click());
    expect(tl().dataset.playing).toBe("false");
    act(() => void vi.advanceTimersByTime(2000));
    expect(tl().dataset.frame).toBe("1");
    expect(root.querySelector("[data-testid=tl-say]")?.textContent).toBe("いま 10秒");
  });

  it("steps with the buttons and the keyboard", () => {
    mount();
    act(() => btn("一時停止")?.click());
    act(() => btn("1コマ進む")?.click());
    act(() => btn("1コマ進む")?.click());
    expect(tl().dataset.frame).toBe("2");
    const fig = root.querySelector("[role=slider]") as HTMLElement;
    const key = (k: string) =>
      act(() => void fig.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })));
    key("ArrowLeft");
    expect(tl().dataset.frame).toBe("1");
    key("End");
    expect(tl().dataset.frame).toBe("4");
    expect(fig.getAttribute("aria-valuenow")).toBe("60");
    key("Home");
    expect(tl().dataset.frame).toBe("0");
    key(" ");
    expect(tl().dataset.playing).toBe("true");
    key(" ");
    expect(tl().dataset.playing).toBe("false");
  });

  it("with reduced motion shows the whole record still and offers no play button", () => {
    reduce = true;
    mount();
    expect(tl().dataset.playing).toBe("false");
    expect(tl().dataset.frame).toBe("4");
    expect(marks()).toBe(3);
    expect(btn("再生")).toBeNull();
    expect(btn("一時停止")).toBeNull();
    act(() => btn("1コマ戻る")?.click());
    expect(tl().dataset.frame).toBe("3");
    expect(root.textContent).toContain("動きを減らす設定のため");
  });

  it("formats seconds", () => {
    expect(formatSeconds(0)).toBe("0秒");
    expect(formatSeconds(200)).toBe("3分20秒");
    expect(formatSeconds(600)).toBe("10分");
  });
});
